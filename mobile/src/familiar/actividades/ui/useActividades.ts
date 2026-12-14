import { useCallback, useEffect, useRef, useState } from 'react';
import { ErrorDelContrato, ErrorSinConexion } from '../../../compartido/http/errores';
import type {
  Actividad,
  DecisionDeAprobacion,
  PuertoActividades,
} from '../datos/puertoActividades';

/**
 * Gancho del listado del día en el panel del familiar (P18 + P17). La regla
 * es la del panel: TODO lo que se muestra lo contesta el servidor — la
 * rutina de un día local llega tal cual (`date` del sobre, actividades en
 * SU orden) y ninguna acción agrega ni quita nada a mano. El error se
 * muestra con SU mensaje del sobre (RG-2) y tiene UNA salida: recargar
 * (RG-4). Un 401 avisa al navegador (S12); los avisos de omisión y el día
 * vacío son estados de la pantalla, no errores (RG-4).
 */
export type EstadoActividades =
  | { tipo: 'cargando' }
  | {
      tipo: 'exito';
      /** El día:`?date` del contrato — edición TRANSMITIDA en el sobre, nunca calculada. */
      fecha: string;
      actividades: Actividad[];
      /**
       * Aviso fijo del 204 del retiro (P18 · HU-016): el retiro es SUAVE —
       * hoy en adelante sale de la rutina y el historial queda conservado.
       */
      aviso?: 'actividadRetirada';
    }
  | { tipo: 'error'; mensaje: string }
  | { tipo: 'sesionVencida' };

export interface PuertosActividades {
  seniorId: string;
  actividades: PuertoActividades;
  /** S12: el navegador limpia la bóveda del cuidador y vuelve al login. */
  alSesionVencida(): void | Promise<void>;
}

export function useActividades(puertos: PuertosActividades): {
  estado: EstadoActividades;
  recargar(): void;
  /** P18: el toque CONFIRMADO del retiro llega acá. */
  retirar(activityId: string): void;
  /**
   * P19 · HU-017: la decisión CONFIRMADA de una pendiente llega acá y viaja
   * por el puerto (`PUT …/approval`). `decidiendo` lleva SU marca en vuelo:
   * nada de doble submit.
   */
  decidir(activityId: string, decision: DecisionDeAprobacion): void;
  /** La actividad cuya decisión está en vuelo; `null` cuando ninguna. */
  decidiendo: string | null;
} {
  const { seniorId, actividades: rutina, alSesionVencida } = puertos;
  const [estado, setEstado] = useState<EstadoActividades>({ tipo: 'cargando' });
  const [decidiendo, setDecidiendo] = useState<string | null>(null);
  const vivo = useRef(true);
  const enVuelo = useRef(false);
  const decisionEnVuelo = useRef<string | null>(null);

  useEffect(() => {
    return () => {
      vivo.current = false;
    };
  }, []);

  const cargarTodo = useCallback(
    async (aviso?: 'actividadRetirada'): Promise<void> => {
      if (enVuelo.current) {
        return;
      }
      enVuelo.current = true;
      setEstado({ tipo: 'cargando' });
      try {
        const sobre = await rutina.listarRutina(seniorId);
        if (vivo.current) {
          setEstado({
            tipo: 'exito',
            fecha: sobre.date,
            actividades: sobre.activities,
            ...(aviso === undefined ? {} : { aviso }),
          });
        }
      } catch (error) {
        if (vivo.current) {
          setEstado(estadoDeError(error, alSesionVencida));
        }
      } finally {
        enVuelo.current = false;
      }
    },
    [seniorId, rutina, alSesionVencida],
  );

  useEffect(() => {
    cargarTodo();
  }, [cargarTodo]);

  const retirar = useCallback(
    async (activityId: string): Promise<void> => {
      if (enVuelo.current) {
        return;
      }
      enVuelo.current = true;
      try {
        await rutina.retirar(seniorId, activityId);
        enVuelo.current = false;
        // El 204 ya escribió el retiro: la rutina nueva lee DEL SERVIDOR.
        await cargarTodo('actividadRetirada');
      } catch (error) {
        enVuelo.current = false;
        if (vivo.current) {
          setEstado(estadoDeError(error, alSesionVencida));
        }
      }
    },
    [seniorId, rutina, cargarTodo, alSesionVencida],
  );

  const decidir = useCallback(
    async (activityId: string, decision: DecisionDeAprobacion): Promise<void> => {
      // Nada de doble submit: UNA decisión en vuelo; la marca por actividad
      // es la que deshabilita SUS botones.
      if (decisionEnVuelo.current !== null) {
        return;
      }
      decisionEnVuelo.current = activityId;
      setDecidiendo(activityId);
      try {
        await rutina.decidir(seniorId, activityId, decision);
        decisionEnVuelo.current = null;
        setDecidiendo(null);
        // El servidor ya escribió la decisión: la rutina nueva lee DEL
        // SERVIDOR (el estado del servidor manda, igual que el retiro). El
        // reintento idempotente del mismo signo también cae aquí: otro 200
        // y otra relectura honesta. Un rechazo del contrato NO relee: la
        // lista que hay sigue siendo la verdad.
        await cargarTodo();
      } catch (error) {
        decisionEnVuelo.current = null;
        setDecidiendo(null);
        if (vivo.current) {
          setEstado(estadoDeError(error, alSesionVencida));
        }
      }
    },
    [seniorId, rutina, cargarTodo, alSesionVencida],
  );

  return {
    estado,
    recargar: cargarTodo,
    retirar,
    decidir,
    decidiendo,
  };
}

function estadoDeError(
  error: unknown,
  alSesionVencida: () => void | Promise<void>,
): EstadoActividades {
  if (error instanceof ErrorDelContrato) {
    if (error.estado === 401) {
      // S12: nada de una rutina que mienta; el navegador cierra la sesión.
      alSesionVencida();
      return { tipo: 'sesionVencida' };
    }
    // RG-2: el mensaje es el del sobre, sea 400, 404 SENIOR_NOT_FOUND o el
    // 404 ACTIVITY_NOT_FOUND del retiro.
    return { tipo: 'error', mensaje: error.message };
  }
  return { tipo: 'error', mensaje: error instanceof ErrorSinConexion ? error.message : 'sin conexión' };
}
