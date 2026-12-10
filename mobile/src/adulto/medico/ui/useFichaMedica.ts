import { useCallback, useEffect, useRef, useState } from 'react';
import { ErrorDelContrato } from '../../../compartido/http/errores';
import { esRevocacionDeVinculo } from '../../desvinculacion/guardia';
import type { CopiaFichaMedica } from '../datos/almacenFicha';
import type { PuertoFichaMedica } from '../datos/repositorioFichaMedica';
import type { FichaMedica } from '../dominio/fichaMedica';

/**
 * La frase sin sobre del contrato. Con red caída la salida que cabe es
 * reintentar (RG-4); el texto entero del sobre sale por `ErrorDelContrato`.
 */
const FRASE_SIN_CONEXION = 'Sin conexión.';

/** Los códigos del sobre que NO tienen vuelta por la red (P15 S5). */
const CODIGOS_SIN_REINTENTO = ['UNAUTHORIZED', 'SENIOR_NOT_FOUND'];

/**
 * Los estados de la tarjeta (RG-4). `cargando` es la lectura en vuelo (o el
 * reintento); `ficha` dice si lo mostrado viene de la bóveda (S4); `error`
 * lleva la frase del contrato y UNA salida (S5).
 */
export type EstadoFicha =
  | { tipo: 'cargando' }
  | { tipo: 'ficha'; ficha: FichaMedica; guardada: boolean }
  | { tipo: 'error'; frase: string; salida: 'reintentar' | 'volver' };

export interface DependenciasFicha {
  ficha: PuertoFichaMedica;
  copia: CopiaFichaMedica;
  /**
   * P16a (RF-16.1): la revalidación con la sesión muerta (401/sv o
   * `SENIOR_NOT_FOUND`) NOTICA al navegador — la limpieza de la bóveda y el
   * salto a P10 son del navegador raíz; RG-4 del estado de la tarjeta queda
   * intacto (S5). Mismo hilo «un 401 avisa al navegador» que el binario
   * familiar.
   */
  alRevocar?: ((error: ErrorDelContrato) => void) | undefined;
}

export interface FichaEnMarcha {
  estado: EstadoFicha;
  reintentar: () => void;
}

/**
 * El texto y la salida que manda el sobre: la frase es la DEL CONTRATO, nunca
 * inventada (RG-2). Un 404 o un 401 no se «arreglan» reintentando: la única
 * salida que corresponde es volver, sin credenciales de por medio (S3, skill
 * senior-ui-wcag §4).
 */
function salidaDelRechazo(error: unknown): {
  frase: string;
  salida: 'reintentar' | 'volver';
} | null {
  if (!(error instanceof ErrorDelContrato)) {
    return null;
  }
  const salida = CODIGOS_SIN_REINTENTO.includes(error.codigo) ? 'volver' : 'reintentar';
  return { frase: error.message, salida };
}

/**
 * F2 · los códigos del sobre que señalan un vínculo MUERTO en el servidor
 * (desvinculación, perfil retirado). La desvinculación real no la ejecuta
 * esta pantalla: la hace el backend con `DELETE /api/seniors/:id/device`
 * subiendo la versión de sesión, y el teléfono la descubre por este error.
 * Lo que muere AQUÍ es la copia de la ficha — datos de salud de un token que
 * ya no sirve no pueden seguir disponibles «offline» —. El retiro del PAR de
 * sesión local (almacén + secretos) es de P16, PENDIENTE: acá no se hace y
 * no se da por hecho.
 */
async function limpiarCopiaSiVinculoMuerto(copia: CopiaFichaMedica): Promise<void> {
  try {
    await copia.borrar();
  } catch {
    // La bóveda que se niega a borrar no cuelga el error ni lo sepulta: el
    // estado de la tarjeta ya no va a leer de esta copia (S5, RG-4).
  }
}

export function useFichaMedica({ ficha, copia, alRevocar }: DependenciasFicha): FichaEnMarcha {
  const fichaRef = useRef(ficha);
  const copiaRef = useRef(copia);
  fichaRef.current = ficha;
  copiaRef.current = copia;

  const [estado, setEstado] = useState<EstadoFicha>({ tipo: 'cargando' });
  const vivoRef = useRef(true);

  /**
   * Una lectura contra la red. El éxito es la única puerta que refresca la
   * bóveda (S4); un 404/401 sale error del sobre (S5); sin red prima la
   * copia que ya está en pantalla — si no hay copia, error con salida.
   */
  const revalidar = useCallback(async () => {
    try {
      const leida = await fichaRef.current.leer();
      if (!vivoRef.current) {
        return;
      }
      setEstado({ tipo: 'ficha', ficha: leida, guardada: false });
      try {
        await copiaRef.current.guardar(leida);
      } catch {
        // La bóveda que se niega no tumba la pantalla: la ficha ya está
        // en ella. Es la copia la que pierde el respaldo, y se nota en el
        // próximo arranque sin red.
      }
      return;
    } catch (error) {
      if (!vivoRef.current) {
        return;
      }
      const rechazo = salidaDelRechazo(error);
      if (rechazo !== null) {
        // F2: si el sobre dice que el vínculo murió (401/404), la copia de la
        // ficha muere con él ANTES de mostrar el error.
        if (
          error instanceof ErrorDelContrato &&
          CODIGOS_SIN_REINTENTO.includes(error.codigo)
        ) {
          await limpiarCopiaSiVinculoMuerto(copiaRef.current);
          // P16a: la desvinculación REAL se notica al navegador acá — el
          // teléfono no adivina por push (R4 diferido): la transición a P10
          // se arma UNA vez, y el par de sesión local lo retira el navegador.
          if (esRevocacionDeVinculo(error)) {
            alRevocar?.(error);
          }
        }
        setEstado({ tipo: 'error', ...rechazo });
        return;
      }
      // Sin red ni otro error del sobre: si hay copia, sigue la ficha
      // guardada — el adulto no ve un error de mensajería (S4). La lectura
      // de la bóveda también puede rechazar (F3): vale «sin copia».
      let guardada: FichaMedica | null = null;
      try {
        guardada = await copiaRef.current.leer();
      } catch {
        guardada = null;
      }
      if (!vivoRef.current) {
        return;
      }
      if (guardada !== null) {
        setEstado({ tipo: 'ficha', ficha: guardada, guardada: true });
        return;
      }
      setEstado({ tipo: 'error', frase: FRASE_SIN_CONEXION, salida: 'reintentar' });
    }
  }, [alRevocar]);

  /**
   * Al montar: primero lo guardado (S4, la app no espera la red) y después
   * el revalidado. Con 404/401 el error REEMPLAZA a la copia guardada: una
   * tarjeta vacía por revocación sería peor que el error visible (S5).
   */
  const arrancar = useCallback(async () => {
    // F3: la lectura de la bóveda puede RECHAZAR (Keystore negado, p. ej. tras
    // un cambio de bloqueo de pantalla). Un rechazo vale «sin copia»: la
    // tarjeta sigue su camino a la red en vez de quedar colgada en
    // «Cargando» — exactamente lo peor en la pantalla de emergencia.
    let guardada: FichaMedica | null = null;
    try {
      guardada = await copiaRef.current.leer();
    } catch {
      guardada = null;
    }
    if (!vivoRef.current) {
      return;
    }
    if (guardada !== null) {
      setEstado({ tipo: 'ficha', ficha: guardada, guardada: true });
    }
    await revalidar();
  }, [revalidar]);

  const reintentar = useCallback(() => {
    setEstado({ tipo: 'cargando' });
    revalidar();
  }, [revalidar]);

  useEffect(() => {
    vivoRef.current = true;
    arrancar();
    return () => {
      vivoRef.current = false;
    };
  }, [arrancar]);

  return { estado, reintentar };
}
