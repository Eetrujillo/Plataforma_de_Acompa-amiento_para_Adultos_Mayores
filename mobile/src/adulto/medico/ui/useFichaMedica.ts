import { useCallback, useEffect, useRef, useState } from 'react';
import { ErrorDelContrato } from '../../../compartido/http/errores';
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

export function useFichaMedica({ ficha, copia }: DependenciasFicha): FichaEnMarcha {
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
        setEstado({ tipo: 'error', ...rechazo });
        return;
      }
      // Sin red ni otro error del sobre: si hay copia, sigue la ficha
      // guardada — el adulto no ve un error de mensajería (S4).
      const guardada = await copiaRef.current.leer();
      if (!vivoRef.current) {
        return;
      }
      if (guardada !== null) {
        setEstado({ tipo: 'ficha', ficha: guardada, guardada: true });
        return;
      }
      setEstado({ tipo: 'error', frase: FRASE_SIN_CONEXION, salida: 'reintentar' });
    }
  }, []);

  /**
   * Al montar: primero lo guardado (S4, la app no espera la red) y después
   * el revalidado. Con 404/401 el error REEMPLAZA a la copia guardada: una
   * tarjeta vacía por revocación sería peor que el error visible (S5).
   */
  const arrancar = useCallback(async () => {
    const guardada = await copiaRef.current.leer();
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
