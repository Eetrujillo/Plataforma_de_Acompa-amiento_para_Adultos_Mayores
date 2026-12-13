import { useCallback, useEffect, useRef, useState } from 'react';
import { ErrorDelContrato } from '../../../compartido/http/errores';
import type { Almacen } from '../../../compartido/almacen/almacen';
import type { PuertoSos } from '../datos/repositorioSos';
import {
  INTERVALO_REINTENTO_SOS_MS,
  encolarSos,
  leerColaSos,
  retirarPrimeraSos,
} from '../datos/colaSos';
import { aInstanteContrato, instanteEnVentana } from '../dominio/instante';
import { MS_PRESION_SOSTENIDA, restaPresion, type PlanPresion } from '../dominio/presion';
import type { AlertaSos } from '../dominio/alerta';

/** S5: la frase exacta del contrato para «sin conexión, reintenta». */
const FRASE_SIN_CONEXION = 'Sin conexión. Reintentando…';
/** S11: la única salida que el adulto tiene con la sesión vencida (HU-009). */
const FRASE_REVINCULAR = 'Pídele a tu familiar un QR nuevo.';
/** S5: fuera de la ventana el rechazo es seguro: se queda y se dice. */
const FRASE_COLA_VIEJA = 'La alerta lleva más de un día pendiente.';

/** Cada cuanto el contador del texto refresca mientras la prensa corre. */
const TICK_PRESION_MS = 200;

/**
 * Los estados visibles del SOS (S3, S5, S7, S9). `pendiente` es la alerta
 * persistida que aún no confirma el servidor; `frase` dice por qué (del
 * sobre del contrato, por `code` — nunca inventada, S12).
 */
export type EstadoSos =
  | { tipo: 'reposo' }
  | { tipo: 'presionando'; restaMs: number }
  | { tipo: 'activa'; alerta: AlertaSos }
  | { tipo: 'pendiente'; frase: string | null };

/**
 * S12: el texto sale del sobre por `code`. Un 401 conserva la cola y agrega
 * la única salida del adulto: volver a vincular (S11). Lo que no es del
 * contrato lleva el genérico, no una frase nueva.
 */
function fraseDeRechazo(error: unknown): string {
  if (error instanceof ErrorDelContrato) {
    return error.codigo === 'UNAUTHORIZED'
      ? `${error.message}. ${FRASE_REVINCULAR}`
      : error.message;
  }
  return FRASE_SIN_CONEXION;
}

/** Firma del timer inyectable: agenda y devuelve cómo cancelar. */
export type Programador = (ejecutar: () => void, ms: number) => () => void;

function agendarConTimeout(ejecutar: () => void, ms: number): () => void {
  const id = setTimeout(ejecutar, ms);
  return () => clearTimeout(id);
}

export interface DependenciasSos {
  sos: PuertoSos;
  almacen: Almacen;
  /** Reloj inyectado (patrón de `useRutina`): el instante no se lee solo. */
  reloj?: () => number;
  /** Timer explícito e inyectable: ninguna prueba espera tiempo real. */
  programar?: Programador;
}

export interface SosEnMarcha {
  estado: EstadoSos;
  /** onPressIn del botón (S2). */
  iniciarPresion: () => void;
  /** onPressOut del botón: soltar antes cancela SIN mensaje (S3). */
  soltarPresion: () => void;
}

/**
 * P14 · el orquestador del botón del SOS. La prensa se mide acá con el timer
 * inyectado; al completarse (S2) el instante se captura UNA vez (S4), se
 * persiste ANTES de la red (S5) y la cola reenvía cada 15 s sin descartarse
 * jamás, ni siquiera con un 401 (S11).
 */
export function useSos({
  sos,
  almacen,
  reloj = Date.now,
  programar = agendarConTimeout,
}: DependenciasSos): SosEnMarcha {
  const relojRef = useRef(reloj);
  const programarRef = useRef(programar);
  relojRef.current = reloj;
  programarRef.current = programar;

  const [estado, setEstado] = useState<EstadoSos>({ tipo: 'reposo' });

  /** El plan de la prensa vive en un ref: los timers no lo cambian. */
  const planRef = useRef<PlanPresion>({ tipo: 'reposo' });
  const canceladoresPrensaRef = useRef<Array<() => void>>([]);
  const mandandoRef = useRef(false);
  const vivoRef = useRef(true);

  const cancelarPrensa = useCallback(() => {
    for (const cancelar of canceladoresPrensaRef.current) {
      cancelar();
    }
    canceladoresPrensaRef.current = [];
  }, []);

  const enviar = useCallback(() => {
    if (!vivoRef.current || mandandoRef.current) {
      return;
    }
    const primera = leerColaSos(almacen)[0];
    if (primera === undefined) {
      return;
    }
    if (!instanteEnVentana(Date.parse(primera.activatedAt), relojRef.current())) {
      // S8 (HU-030): una alerta encolada NUNCA se descarta — ni por
      // reintentos agotados ni por la ventana vencida. Fuera de la ventana el
      // contrato la rechazaría por siempre, así que no se despacha: queda
      // pendiente con su frase (FRASE_COLA_VIEJA) y el reintento de abajo
      // sigue cada 15 s. Si el reloj vuelve a entrar en ventana, ese mismo
      // reintento la entrega con su instante original (S4).
      if (vivoRef.current) {
        setEstado(previo =>
          previo.tipo === 'pendiente' ? { ...previo, frase: FRASE_COLA_VIEJA } : previo,
        );
      }
      programarRef.current(enviar, INTERVALO_REINTENTO_SOS_MS);
      return;
    }
    mandandoRef.current = true;
    sos
      .activar(primera.activatedAt)
      .then(alerta => {
        mandandoRef.current = false;
        if (!vivoRef.current) {
          return;
        }
        // S5/S7: la respuesta del contrato retira SÓLO esa alerta; si queda
        // otra, la pantalla sigue pendiente y el reintento sigue cada 15 s.
        retirarPrimeraSos(almacen);
        if (leerColaSos(almacen).length === 0) {
          setEstado({ tipo: 'activa', alerta });
        } else {
          setEstado({ tipo: 'pendiente', frase: null });
          programarRef.current(enviar, INTERVALO_REINTENTO_SOS_MS);
        }
      })
      .catch((error: unknown) => {
        mandandoRef.current = false;
        if (!vivoRef.current) {
          return;
        }
        // S5/S11: fracasar no descarta nada — ni siquiera un 401.
        setEstado({ tipo: 'pendiente', frase: fraseDeRechazo(error) });
        programarRef.current(enviar, INTERVALO_REINTENTO_SOS_MS);
      });
  }, [almacen, sos]);

  const completar = useCallback(() => {
    cancelarPrensa();
    planRef.current = { tipo: 'reposo' };
    // S4: el instante se captura UNA VEZ, cuando la presión se COMPLETA.
    // Los reintentos reusan esta marca, jamás la de su propio reloj.
    encolarSos(almacen, aInstanteContrato(relojRef.current()));
    // S5: persistir ANTES de cualquier intento de red.
    setEstado({ tipo: 'pendiente', frase: null });
    enviar();
  }, [almacen, cancelarPrensa, enviar]);

  const iniciarPresion = useCallback(() => {
    if (planRef.current.tipo === 'presionando') {
      return; // S2: la prensa ya corre; no reinicia el conteo.
    }
    const inicio = relojRef.current();
    planRef.current = { tipo: 'presionando', inicio };
    canceladoresPrensaRef.current.push(
      programarRef.current(completar, MS_PRESION_SOSTENIDA),
    );

    /** S10: el texto del contador corre con el reloj inyectado. */
    const contador = (): void => {
      if (planRef.current.tipo !== 'presionando' || !vivoRef.current) {
        return;
      }
      setEstado({ tipo: 'presionando', restaMs: restaPresion(inicio, relojRef.current()) });
      canceladoresPrensaRef.current.push(programarRef.current(contador, TICK_PRESION_MS));
    };
    canceladoresPrensaRef.current.push(programarRef.current(contador, TICK_PRESION_MS));

    setEstado({ tipo: 'presionando', restaMs: MS_PRESION_SOSTENIDA });
  }, [completar]);

  /**
   * S3: soltar antes de los 3 s deshace el progreso y no manda NADA — ni
   * alerta, ni error, ni texto. Es una decisión de producto: quien duda no
   * recibe un regaño.
   */
  const soltarPresion = useCallback(() => {
    if (planRef.current.tipo !== 'presionando') {
      return;
    }
    cancelarPrensa();
    planRef.current = { tipo: 'reposo' };
    setEstado({ tipo: 'reposo' });
  }, [cancelarPrensa]);

  useEffect(() => {
    vivoRef.current = true;

    const cancelarArranque = programarRef.current(() => {
      if (!vivoRef.current) {
        return;
      }
      if (leerColaSos(almacen).length > 0) {
        // S5: con cola pendiente el envío manda — es él quien confirma el
        // estado; la lectura no corre en esta sesión de arranque.
        setEstado(previo =>
          previo.tipo === 'reposo' ? { tipo: 'pendiente', frase: null } : previo,
        );
        enviar();
        return;
      }
      // S9: la lectura al arrancar — una alerta activa de una sesión anterior
      // se ve como activa, no como si nada hubiera pasado. La lectura no
      // dispara nada (S9): no encola, no manda, no avisa.
      sos
        .leerAlerta()
        .then(alerta => {
          if (!vivoRef.current) {
            return;
          }
          setEstado(previo =>
            previo.tipo === 'reposo' && alerta !== null ? { tipo: 'activa', alerta } : previo,
          );
        })
        .catch(() => {
          // Sin dato del servidor no se declara nada: el reposo se queda y la
          // emergencia real la dispara la prensa, no la lectura.
        });
    }, 0);

    return () => {
      vivoRef.current = false;
      cancelarArranque();
      cancelarPrensa();
    };
  }, [almacen, sos, enviar, cancelarPrensa]);

  return { estado, iniciarPresion, soltarPresion };
}
