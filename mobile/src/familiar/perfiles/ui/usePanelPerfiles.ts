import { useCallback, useEffect, useRef, useState } from 'react';
import { ErrorDelContrato, ErrorSinConexion } from '../../../compartido/http/errores';
import type { PerfilSenior } from '../datos/puertoPerfiles';

/**
 * Gancho del panel del familiar (P5, T2). El panel es el espejo del
 * contrato: la lista carga al montar y se mantiene en el ORDEN del
 * servidor (S1); una lista vacía es un 200 y un éxito, no un error (S1);
 * un `refrescarPerfil` traduce el 404 de un perfil que ya no está vinculado
 * con el mensaje del sobre —nunca un 403 ni un volcado (S2)— y su única
 * salida vuelve a preguntar al servidor. Un 401 avisa al navegador (S12):
 * la sesión se cierra y el panel太阳能 no dibuja una lista que mienta.
 */
export type EstadoPanel =
  | { tipo: 'cargando' }
  | { tipo: 'exito'; seniors: PerfilSenior[] }
  | { tipo: 'error'; mensaje: string }
  | { tipo: 'sesionVencida' };

export interface PuertosPanelPerfiles {
  listar(): Promise<PerfilSenior[]>;
  obtener(id: string): Promise<PerfilSenior>;
  /** S12: el navegador limpia la bóveda del cuidador y vuelve al login. */
  alSesionVencida(): void | Promise<void>;
}

export function usePanelPerfiles(puertos: PuertosPanelPerfiles): {
  estado: EstadoPanel;
  /** La única salida del error: pedirle la lista al servidor, de nuevo. */
  recargar(): void;
  /** Relee UN perfil; si desapareció, muestra el mensaje del contrato (S2). */
  refrescarPerfil(id: string): void;
} {
  const [estado, setEstado] = useState<EstadoPanel>({ tipo: 'cargando' });
  const vivo = useRef(true);
  const enVuelo = useRef(false);

  useEffect(() => {
    return () => {
      vivo.current = false;
    };
  }, []);

  const cargar = useCallback(async (): Promise<void> => {
    if (enVuelo.current) {
      return;
    }
    enVuelo.current = true;
    setEstado({ tipo: 'cargando' });
    try {
      const seniors = await puertos.listar();
      // S1: la respuesta del servidor es la lista, con SU orden.
      if (vivo.current) {
        setEstado({ tipo: 'exito', seniors });
      }
    } catch (error) {
      if (vivo.current) {
        setEstado(estadoDeError(error, puertos.alSesionVencida));
      }
    } finally {
      enVuelo.current = false;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    cargar();
  }, [cargar]);

  const refrescarPerfil = useCallback(
    async (id: string): Promise<void> => {
      if (enVuelo.current) {
        return;
      }
      enVuelo.current = true;
      try {
        const refrescado = await puertos.obtener(id);
        // El repuesto entra en SU lugar: el orden del servidor no se toca (S1).
        if (vivo.current) {
          setEstado(previo => {
            if (previo.tipo !== 'exito') {
              return previo;
            }
            const seniors = previo.seniors.map(perfil => (perfil.id === id ? refrescado : perfil));
            return { tipo: 'exito', seniors };
          });
        }
      } catch (error) {
        if (vivo.current) {
          setEstado(estadoDeError(error, puertos.alSesionVencida));
        }
      } finally {
        enVuelo.current = false;
      }
    },
    [puertos],
  );

  return {
    estado,
    recargar: cargar,
    refrescarPerfil,
  };
}

function estadoDeError(error: unknown, alSesionVencida: () => void | Promise<void>): EstadoPanel {
  if (error instanceof ErrorDelContrato) {
    if (error.estado === 401) {
      // S12: un 401 del panel cierra la sesión por medio del navegador,
      // nunca muestra una lista vacía que parezca «no tenés adultos mayores».
      alSesionVencida();
      return { tipo: 'sesionVencida' };
    }
    // RG-2: el mensaje que se muestra es el del sobre del contrato.
    return { tipo: 'error', mensaje: error.message };
  }
  return { tipo: 'error', mensaje: error instanceof ErrorSinConexion ? error.message : 'sin conexión' };
}
