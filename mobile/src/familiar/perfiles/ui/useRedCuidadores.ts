import { useCallback, useEffect, useRef, useState } from 'react';
import { ErrorDelContrato, ErrorSinConexion } from '../../../compartido/http/errores';
import type { CuidadorVinculado, PuertoRed } from '../datos/puertoRed';

/**
 * Gancho de la red de cuidadores (P8 · HU-005, desvincular de HU-012), tras
 * S2 de rol-cuidador (T9): cada perfil de Adulto Mayor tiene UN único
 * Familiar y la UI ya no ofrece invitar familiares secundarios, así que el
 * gancho ya no carga ni lista invitaciones ni expone invitar ni
 * revocarInvitacion. El puerto (PuertoRed) y sus rutas quedan completos: lo
 * que desaparece es la superficie visible, no el contrato. La regla es la
 * del panel: TODO lo que se muestra lo contesta el servidor — ninguna
 * acción agrega ni quita nada a mano — y el error se muestra con SU mensaje
 * del sobre (RG-2), con UNA salida: recargar (RG-4). Un 401 avisa al
 * navegador (S12).
 */
export type EstadoRed =
  | { tipo: 'cargando' }
  | { tipo: 'exito'; cuidadores: CuidadorVinculado[] }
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

  const cargarCuidadores = useCallback(async (): Promise<void> => {
    if (enVuelo.current) {
      return;
    }
    enVuelo.current = true;
    setEstado({ tipo: 'cargando' });
    try {
      const cuidadores = await red.listarCuidadores(seniorId);
      if (vivo.current) {
        // El listado llega en SU orden; el estado es lo que dice el servidor.
        setEstado({ tipo: 'exito', cuidadores });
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
    cargarCuidadores();
  }, [cargarCuidadores]);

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
        await cargarCuidadores();
      } catch (error) {
        enVuelo.current = false;
        if (vivo.current) {
          setEstado(estadoDeError(error, alSesionVencida));
        }
      }
    },
    [seniorId, red, cargarCuidadores, alSesionVencida],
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
        await cargarCuidadores();
      } catch (error) {
        enVuelo.current = false;
        if (vivo.current) {
          setEstado(estadoDeError(error, alSesionVencida));
        }
      }
    },
    [seniorId, red, cargarCuidadores, alSesionVencida],
  );

  return {
    estado,
    recargar: cargarCuidadores,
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
