/**
 * Gancho de la desvinculación del DISPOSITIVO (P9 · HU-012). La regla de la
 * rama es la de P8: TODO lo que se muestra lo contesta el servidor — ninguna
 * acción agrega ni quita nada a mano — y el error sube con SU mensaje del
 * sobre (RG-2), con UNA salida (RG-4); un 401 avisa al navegador (S12).
 *
 * P9a (RF-9.1): el DELETE `/:id/device` SOLO sale desde `desvincular()`, que
 * la pantalla llama desde su tarjeta de confirmación; sin confirmación no
 * hay pedido. P9b (RF-9.2): tras el `204` el perfil se relee del servidor
 * (la respuesta no trae cuerpo) y se avisa al flujo, que regresa y remonta
 * el panel refrescando. P9c (RF-9.3): si el sobre responde
 * `409 CURRENT_OWNER`, se muestra SU mensaje y se ofrece transferir la
 * etiqueta con el puerto de P8 (`asignarPrincipal`) antes de reintentar.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { ErrorDelContrato, ErrorSinConexion } from '../../../compartido/http/errores';
import type { PerfilSenior, PuertoPerfiles } from '../datos/puertoPerfiles';
import type { CuidadorVinculado, PuertoRed } from '../datos/puertoRed';

export interface PuertosDesvinculacion {
  seniorId: string;
  perfiles: PuertoPerfiles;
  red: PuertoRed;
  alSesionVencida(): void | Promise<void>;
  alDesvinculacionExitosa(): void;
}

export interface ContextoVinculacion {
  senior: PerfilSenior;
  cuidadores: CuidadorVinculado[];
}

export interface BloqueTransferencia {
  mensaje: string;
  alternativas: CuidadorVinculado[];
  transferidaA?: string;
}

export type EstadoDesvinculacion =
  | { tipo: 'cargando' }
  | { tipo: 'exito'; contexto: ContextoVinculacion }
  | { tipo: 'error'; mensaje: string; origen: 'carga' | 'desv'; transferencia?: BloqueTransferencia }
  | { tipo: 'sesionVencida' };

export function useDesvinculacionDispositivo(puertos: PuertosDesvinculacion): {
  estado: EstadoDesvinculacion;
  reintentar(): void;
  desvincular(): void;
  transferirA(caregiverId: string): void;
} {
  const { seniorId, perfiles, red, alSesionVencida, alDesvinculacionExitosa } = puertos;
  const [estado, setEstado] = useState<EstadoDesvinculacion>({ tipo: 'cargando' });
  const contexto = useRef<ContextoVinculacion | null>(null);
  const bloqueDelSobre = useRef<{ mensaje: string; alternativas: CuidadorVinculado[] } | null>(null);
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
      const [senior, cuidadores] = await Promise.all([
        perfiles.obtener(seniorId),
        red.listarCuidadores(seniorId),
      ]);
      const nuevoContexto = { senior, cuidadores };
      contexto.current = nuevoContexto;
      bloqueDelSobre.current = null;
      if (vivo.current) {
        setEstado({ tipo: 'exito', contexto: nuevoContexto });
      }
    } catch (error) {
      if (vivo.current) {
        setEstado(estadoDeError(error, alSesionVencida, 'carga'));
      }
    } finally {
      enVuelo.current = false;
    }
  }, [seniorId, perfiles, red, alSesionVencida]);

  useEffect(() => {
    cargarTodo();
  }, [cargarTodo]);

  const desvincular = useCallback(async (): Promise<void> => {
    if (enVuelo.current) {
      return;
    }
    enVuelo.current = true;
    setEstado({ tipo: 'cargando' });
    try {
      await red.desvincularDispositivo(seniorId);
      const senior = await perfiles.obtener(seniorId);
      const conservado = contexto.current?.cuidadores ?? [];
      const nuevoContexto = { senior, cuidadores: conservado };
      if (vivo.current) {
        contexto.current = nuevoContexto;
        setEstado({ tipo: 'exito', contexto: nuevoContexto });
        alDesvinculacionExitosa();
      }
    } catch (error) {
      if (vivo.current) {
        const siguiente = estadoDeError(error, alSesionVencida, 'desv', contexto);
        if (siguiente.tipo === 'error' && siguiente.transferencia !== undefined) {
          // P9c · RF-9.3: el bloque del sobre queda listo para ofrecer la
          // transferencia con el puerto de P8 antes de reintentar.
          bloqueDelSobre.current = siguiente.transferencia;
        }
        setEstado(siguiente);
      }
    } finally {
      enVuelo.current = false;
    }
  }, [seniorId, red, perfiles, alSesionVencida, alDesvinculacionExitosa]);

  const transferirA = useCallback(
    async (caregiverId: string): Promise<void> => {
      const bloqueActual = bloqueDelSobre.current;
      if (enVuelo.current || bloqueActual === null) {
        // La transferencia sólo existe dentro del bloque del 409 (RF-9.3);
        // fuera de él no hay etiqueta que transferir ni PUT que disparar.
        return;
      }
      enVuelo.current = true;
      setEstado({ tipo: 'cargando' });
      try {
        await red.asignarPrincipal(seniorId, caregiverId);
        const cuidadores = await red.listarCuidadores(seniorId);
        if (vivo.current && contexto.current !== null) {
          const nuevoContexto = { ...contexto.current, cuidadores };
          contexto.current = nuevoContexto;
          const restantes = cuidadores.filter(cuidador => cuidador.role !== 'OWNER');
          bloqueDelSobre.current = { mensaje: bloqueActual.mensaje, alternativas: restantes };
          setEstado({
            tipo: 'error',
            mensaje: bloqueActual.mensaje,
            origen: 'desv',
            transferencia: {
              mensaje: bloqueActual.mensaje,
              alternativas: restantes,
              transferidaA: caregiverId,
            },
          });
        }
      } catch (error) {
        if (vivo.current) {
          // RG-2: el mensaje del sobre del transporte sube tal cual; el
          // reintento vuelve a preguntar al servidor (RG-4).
          setEstado(estadoDeError(error, alSesionVencida, 'desv'));
        }
      } finally {
        enVuelo.current = false;
      }
    },
    [seniorId, red, alSesionVencida],
  );
  const reintentar = useCallback((): void => {
    cargarTodo();
  }, [cargarTodo]);

  return {
    estado,
    reintentar,
    desvincular,
    transferirA,
  };
}

function estadoDeError(
  error: unknown,
  alSesionVencida: () => void | Promise<void>,
  origen: 'carga' | 'desv',
  contextoRef?: { current: ContextoVinculacion | null },
): EstadoDesvinculacion {
  if (error instanceof ErrorDelContrato) {
    if (error.estado === 401) {
      alSesionVencida();
      return { tipo: 'sesionVencida' };
    }
    if (error.estado === 409 && error.codigo === 'CURRENT_OWNER') {
      const alternativas =
        contextoRef?.current === null || contextoRef?.current === undefined
          ? []
          : contextoRef.current.cuidadores.filter(cuidador => cuidador.role !== 'OWNER');
      return {
        tipo: 'error',
        mensaje: error.message,
        origen,
        transferencia: {
          mensaje: error.message,
          alternativas,
        },
      };
    }
    return { tipo: 'error', mensaje: error.message, origen };
  }
  return {
    tipo: 'error',
    mensaje: error instanceof ErrorSinConexion ? error.message : 'sin conexión',
    origen,
  };
}
