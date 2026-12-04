import { useCallback, useEffect, useRef, useState } from 'react';
import { ErrorDelContrato, ErrorSinConexion } from '../../../compartido/http/errores';
import type {
  CuidadorVinculado,
  InvitacionPendiente,
  PuertoRed,
} from '../datos/puertoRed';

/**
 * Gancho de la red de cuidadores (P8 · HU-005 + HU-011, desvincular de
 * HU-012). La regla es la del panel: TODO lo que se muestra lo contesta el
 * servidor — ninguna acción agrega ni quita nada a mano — y el error se
 * muestra con SU mensaje del sobre (RG-2), con UNA salida: recargar (RG-4).
 * Un 401 avisa al navegador (S12); el 202 de la invitación es el mismo
 * estado con cuenta real o inexistente (RF-8.1) y del token no queda nada
 * (RG-3).
 */
export type EstadoRed =
  | { tipo: 'cargando' }
  | {
      tipo: 'exito';
      cuidadores: CuidadorVinculado[];
      invitaciones: InvitacionPendiente[];
      /** Aviso fijo del 202: experiencia idéntica con o sin cuenta (RF-8.1). */
      aviso?: 'invitacionEnviada';
    }
  | { tipo: 'error'; mensaje: string }
  | { tipo: 'sesionVencida' };

export interface PuertosRedCuidadores {
  seniorId: string;
  red: PuertoRed;
  /** S12: el navegador limpia la bóveda del cuidador y vuelve al login. */
  alSesionVencida(): void | Promise<void>;
}

export function useRedCuidadores(puertos: PuertosRedCuidadores): {
  estado: EstadoRed;
  recargar(): void;
  /** P8b. */
  invitar(email: string): void;
  /** P8c. */
  revocarInvitacion(invitationId: string): void;
  /** P8d. */
  asignarPrincipal(caregiverId: string): void;
  /** HU-012. */
  desvincular(caregiverId: string): void;
} {
  const { seniorId, red, alSesionVencida } = puertos;
  const [estado, setEstado] = useState<EstadoRed>({ tipo: 'cargando' });
  const vivo = useRef(true);
  const enVuelo = useRef(false);

  useEffect(() => {
    return () => {
      vivo.current = false;
    };
  }, []);

  const cargarTodo = useCallback(async (): Promise<void> => {
    if (enVuelo.current) {
      return;
    }
    enVuelo.current = true;
    setEstado({ tipo: 'cargando' });
    try {
      const [cuidadores, invitaciones] = await Promise.all([
        red.listarCuidadores(seniorId),
        red.listarInvitaciones(seniorId),
      ]);
      if (vivo.current) {
        // Los dos listados llegan en SU orden; el estado es lo que dice el servidor.
        setEstado({ tipo: 'exito', cuidadores, invitaciones });
      }
    } catch (error) {
      if (vivo.current) {
        setEstado(estadoDeError(error, alSesionVencida));
      }
    } finally {
      enVuelo.current = false;
    }
  }, [seniorId, red, alSesionVencida]);

  useEffect(() => {
    cargarTodo();
  }, [cargarTodo]);

  const recargarInvitaciones = useCallback(
    async (aviso?: 'invitacionEnviada'): Promise<void> => {
      if (enVuelo.current) {
        return;
      }
      enVuelo.current = true;
      try {
        const invitaciones = await red.listarInvitaciones(seniorId);
        if (vivo.current) {
          setEstado(prevEstado => {
            if (prevEstado.tipo !== 'exito') {
              // Evitar que la respuesta de una acción vieja pise un
              // sesionVencida o un error que llegó después.
              return prevEstado;
            }
            return {
              tipo: 'exito',
              cuidadores: prevEstado.cuidadores,
              invitaciones,
              ...(aviso === undefined ? {} : { aviso }),
            };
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
    [red, seniorId, alSesionVencida],
  );

  const invitar = useCallback(
    async (email: string): Promise<void> => {
      if (enVuelo.current) {
        return;
      }
      enVuelo.current = true;
      try {
        await red.invitar(seniorId, email);
        enVuelo.current = false;
        // RF-8.1: el 202 es el mismo en los dos casos; la verdad de la lista
        // pendiente vive en el servidor, no en lo que acabo de mandar.
        await recargarInvitaciones('invitacionEnviada');
      } catch (error) {
        enVuelo.current = false;
        if (vivo.current) {
          setEstado(estadoDeError(error, alSesionVencida));
        }
      }
    },
    [seniorId, red, recargarInvitaciones, alSesionVencida],
  );

  const revocarInvitacion = useCallback(
    async (invitationId: string): Promise<void> => {
      if (enVuelo.current) {
        return;
      }
      enVuelo.current = true;
      try {
        await red.revocarInvitacion(seniorId, invitationId);
        enVuelo.current = false;
        await recargarInvitaciones();
      } catch (error) {
        enVuelo.current = false;
        if (vivo.current) {
          setEstado(estadoDeError(error, alSesionVencida));
        }
      }
    },
    [seniorId, red, recargarInvitaciones, alSesionVencida],
  );

  const asignarPrincipal = useCallback(
    async (caregiverId: string): Promise<void> => {
      if (enVuelo.current) {
        return;
      }
      enVuelo.current = true;
      try {
        await red.asignarPrincipal(seniorId, caregiverId);
        enVuelo.current = false;
        // La etiqueta cambió en el servidor: recargar TODO (el orden y los roles).
        await cargarTodo();
      } catch (error) {
        enVuelo.current = false;
        if (vivo.current) {
          setEstado(estadoDeError(error, alSesionVencida));
        }
      }
    },
    [seniorId, red, cargarTodo, alSesionVencida],
  );

  const desvincular = useCallback(
    async (caregiverId: string): Promise<void> => {
      if (enVuelo.current) {
        return;
      }
      enVuelo.current = true;
      try {
        await red.desvincularCuidador(seniorId, caregiverId);
        enVuelo.current = false;
        await cargarTodo();
      } catch (error) {
        enVuelo.current = false;
        if (vivo.current) {
          setEstado(estadoDeError(error, alSesionVencida));
        }
      }
    },
    [seniorId, red, cargarTodo, alSesionVencida],
  );

  return {
    estado,
    recargar: cargarTodo,
    invitar,
    revocarInvitacion,
    asignarPrincipal,
    desvincular,
  };
}

function estadoDeError(error: unknown, alSesionVencida: () => void | Promise<void>): EstadoRed {
  if (error instanceof ErrorDelContrato) {
    if (error.estado === 401) {
      // S12: nada de una red que mienta; el navegador cierra la sesión.
      alSesionVencida();
      return { tipo: 'sesionVencida' };
    }
    // RG-2: el mensaje es el del sobre, sea 400, 404 o el 409 CURRENT_OWNER.
    return { tipo: 'error', mensaje: error.message };
  }
  return { tipo: 'error', mensaje: error instanceof ErrorSinConexion ? error.message : 'sin conexión' };
}
