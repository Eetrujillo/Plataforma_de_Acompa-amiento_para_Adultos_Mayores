import { useCallback, useEffect, useRef, useState } from 'react';
import { ErrorDelContrato, ErrorSinConexion } from '../../../compartido/http/errores';
import type { AsignacionEnEspacioCuidador, FalloRed, ResultadoRed } from '../../red/dominio/redCuidadores';
import type { PerfilSenior } from '../datos/puertoPerfiles';

/**
 * Gancho del panel del familiar (P5, T2). El panel es el espejo del
 * contrato: la lista carga al montar y se mantiene en el ORDEN del
 * servidor (S1); una lista vacía es un 200 y un éxito, no un error (S1);
 * un `refrescarPerfil` traduce el 404 de un perfil que ya no está vinculado
 * con el mensaje del sobre —nunca un 403 ni un volcado (S2)— y su única
 * salida vuelve a preguntar al servidor. Un 401 avisa al navegador (S12):
 * la sesión se cierra y el panel no dibuja una lista que mienta.
 */
export type EstadoPanel =
  | { tipo: 'cargando' }
  | { tipo: 'exito'; seniors: PerfilSenior[] }
  | { tipo: 'error'; mensaje: string }
  | { tipo: 'sesionVencida' };

/**
 * T6/S1 del `odd/tasks/rol-cuidador.md`: el estado del ESPACIO CUIDADOR,
 * separado a propósito del espacio familiar — cada espacio carga, falla y
 * vacía por sí solo; un fallo de uno no borra al otro.
 */
export type EstadoEspacioCuidador =
  | { tipo: 'cargando' }
  | { tipo: 'exito'; asignaciones: AsignacionEnEspacioCuidador[] }
  | { tipo: 'error'; mensaje: string }
  | { tipo: 'sesionVencida' };

const ESPACIO_CUIDADOR_VACIO: EstadoEspacioCuidador = { tipo: 'exito', asignaciones: [] };

export interface PuertosPanelPerfiles {
  listar(): Promise<PerfilSenior[]>;
  obtener(id: string): Promise<PerfilSenior>;
  /**
   * T6/S1: el Espacio Cuidador (`GET /api/network/assignments`, vía
   * `PuertoRedCuidadores.listarEspacioCuidador`). Opcional en la firma para
   * que el navegador pueda integrarlo por partes: sin el puerto el panel
   * se comporta exactamente como hoy (espacio cuidador vacío, ningún pedido).
   */
  listarEspacioCuidador?(): Promise<ResultadoRed<AsignacionEnEspacioCuidador[]>>;
  /** S12: el navegador limpia la bóveda del cuidador y vuelve al login. */
  alSesionVencida(): void | Promise<void>;
}

export function usePanelPerfiles(puertos: PuertosPanelPerfiles): {
  estado: EstadoPanel;
  /** T6/S1: el estado del espacio cuidador, por separado del familiar. */
  estadoCuidador: EstadoEspacioCuidador;
  /** La única salida del error del espacio familiar: pedir la lista de nuevo. */
  recargar(): void;
  /** T6: la única salida del error del espacio cuidador: pedir SU lista de nuevo. */
  recargarEspacioCuidador(): void;
  /** Relee UN perfil; si desapareció, muestra el mensaje del contrato (S2). */
  refrescarPerfil(id: string): void;
} {
  const [estado, setEstado] = useState<EstadoPanel>({ tipo: 'cargando' });
  const [estadoCuidador, setEstadoCuidador] = useState<EstadoEspacioCuidador>(
    puertos.listarEspacioCuidador === undefined ? ESPACIO_CUIDADOR_VACIO : { tipo: 'cargando' },
  );
  const vivo = useRef(true);
  const enVuelo = useRef(false);
  const enVueloCuidador = useRef(false);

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

  /**
   * T6/S1: la carga del espacio cuidador corre en paralelo con la del
   * familiar y escribe SOLO su estado: un fallo de uno nunca borra al otro.
   */
  const cargarEspacioCuidador = useCallback(async (): Promise<void> => {
    const listar = puertos.listarEspacioCuidador;
    if (listar === undefined) {
      // Sin puerto cableado, el espacio queda éxito-vacío: el panel es el de HOY.
      return;
    }
    if (enVueloCuidador.current) {
      return;
    }
    enVueloCuidador.current = true;
    setEstadoCuidador({ tipo: 'cargando' });
    const resultado = await listar();
    if (vivo.current) {
      setEstadoCuidador(estadoDelEspacioCuidador(resultado, puertos.alSesionVencida));
    }
    enVueloCuidador.current = false;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    cargar();
    cargarEspacioCuidador();
  }, [cargar, cargarEspacioCuidador]);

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
    estadoCuidador,
    recargar: cargar,
    recargarEspacioCuidador: cargarEspacioCuidador,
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

/**
 * T6: el puerto de la red NO lanza — devuelve un `ResultadoRed` discriminado.
 * El 401 llega por su `codigo` del sobre y también cierra la sesión (S12);
 * el mensaje que se muestra es el del contrato, nunca un volcado (RG-2).
 */
function estadoDelEspacioCuidador(
  resultado: ResultadoRed<AsignacionEnEspacioCuidador[]>,
  alSesionVencida: () => void | Promise<void>,
): EstadoEspacioCuidador {
  if (resultado.clase === 'EXITO') {
    return { tipo: 'exito', asignaciones: resultado.datos };
  }
  if (resultado.clase === 'OTRO_ERROR' && resultado.codigo === 'UNAUTHORIZED') {
    alSesionVencida();
    return { tipo: 'sesionVencida' };
  }
  return { tipo: 'error', mensaje: mensajeDeFallo(resultado) };
}

function mensajeDeFallo(fallo: FalloRed): string {
  if (fallo.clase === 'SIN_CONEXION') {
    return 'sin conexión';
  }
  if (fallo.clase === 'OTRO_ERROR') {
    return fallo.mensaje;
  }
  // Los códigos con salida propia del contrato no se dan en esta lectura
  // (es un GET de la propia sesión): sin mensaje del servidor no se inventa
  // ninguno (RG-2), pero el espacio sí muestra SU fallo con SU reintento.
  return 'No pudimos cargar el espacio de cuidador.';
}
