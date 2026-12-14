import { useCallback, useEffect, useRef, useState } from 'react';
import { ErrorDelContrato, ErrorSinConexion } from '../../../compartido/http/errores';
// S3: la aritmética del día es LA MISMA de la bitácora — se reutiliza, no
// se duplica: moverse de día es de CALENDARIO (en UTC, sin el hoy ni el
// horario de verano del teléfono) y el día de partida lo dijo el servidor.
import { diaAnterior, diaSiguiente } from '../../../compartido/bitacora/nota';
import type { PuntoDeUbicacion, PuertoUbicacion } from '../datos/puertoUbicacion';

/**
 * Gancho de la ubicación en el panel del familiar (P23 · HU-027). La regla
 * es la del resto del panel: TODO lo que se muestra lo contesta el
 * servidor — el día del sobre y los puntos en SU orden ascendente. El
 * cliente no reordena ni recalcula (RG-2): el último punto del día es el
 * último del arreglo tal como el servidor lo mandó.
 *
 * S3: los dos controles de día se anclan al `date` DEVUELTO, no al pedido —
 * el hoy del perfil lo resuelve el servidor con su zona (RG-5) y el cliente
 * nunca lo calcula. S2: un día sin puntos es ÉXITO vacío, no un error. Un
 * 401 avisa al navegador (S12); el error tiene UNA salida (RG-4) con SU
 * mensaje del sobre (RG-2, el `404 SENIOR_NOT_FOUND` uniforme incluido).
 */
export type EstadoUbicacion =
  | { tipo: 'cargando' }
  | {
      tipo: 'exito';
      /** El día que el SERVIDOR leyó: el pedido o el hoy del perfil. */
      dia: string;
      /** Los puntos en el orden del servidor (`capturedAt` ascendente). */
      puntos: PuntoDeUbicacion[];
    }
  | { tipo: 'error'; mensaje: string }
  | { tipo: 'sesionVencida' };

export interface PuertosUbicacion {
  seniorId: string;
  ubicacion: PuertoUbicacion;
  /** S12: el navegador limpia la bóveda del cuidador y vuelve al login. */
  alSesionVencida(): void | Promise<void>;
}

export interface Ubicacion {
  estado: EstadoUbicacion;
  /** RG-4: la ÚNICA salida del estado de error, a pedido. */
  recargar(): void;
  /** S3: el día anterior al que el servidor devolvió, no al que se pidió. */
  retrocederDia(): void;
  avanzarDia(): void;
}

export function useUbicacion(puertos: PuertosUbicacion): Ubicacion {
  const { seniorId, ubicacion, alSesionVencida } = puertos;
  const [estado, setEstado] = useState<EstadoUbicacion>({ tipo: 'cargando' });
  const vivo = useRef(true);
  const enVuelo = useRef(false);
  /** El día que se pidió: `undefined` es «el hoy del perfil», no una fecha. */
  const diaPedido = useRef<string | undefined>(undefined);

  useEffect(() => {
    return () => {
      vivo.current = false;
    };
  }, []);

  const cargar = useCallback(
    async (dia: string | undefined): Promise<void> => {
      if (enVuelo.current) {
        return;
      }
      enVuelo.current = true;
      diaPedido.current = dia;
      setEstado({ tipo: 'cargando' });
      try {
        const sobre = await ubicacion.leerPuntos(seniorId, dia);
        if (vivo.current) {
          setEstado({ tipo: 'exito', dia: sobre.date, puntos: sobre.points });
        }
      } catch (error) {
        if (vivo.current) {
          setEstado(estadoDeError(error, alSesionVencida));
        }
      } finally {
        enVuelo.current = false;
      }
    },
    [seniorId, ubicacion, alSesionVencida],
  );

  useEffect(() => {
    cargar(undefined);
  }, [cargar]);

  // S3: la navegación se ancla al día DEVUELTO (`estado.dia`), que es el
  // que el servidor resolvió — si el cliente pidió el hoy del perfil, es
  // ese hoy el que se mueve, nunca el del teléfono.
  const retrocederDia = useCallback((): void => {
    if (estado.tipo !== 'exito') {
      return;
    }
    cargar(diaAnterior(estado.dia));
  }, [estado, cargar]);

  const avanzarDia = useCallback((): void => {
    if (estado.tipo !== 'exito') {
      return;
    }
    cargar(diaSiguiente(estado.dia));
  }, [estado, cargar]);

  return {
    estado,
    recargar: () => {
      cargar(diaPedido.current);
    },
    retrocederDia,
    avanzarDia,
  };
}

/** RG-2: el mensaje es el del sobre — el `404 SENIOR_NOT_FOUND` incluido. */
function estadoDeError(
  error: unknown,
  alSesionVencida: () => void | Promise<void>,
): EstadoUbicacion {
  if (error instanceof ErrorDelContrato) {
    if (error.estado === 401) {
      // S12: nada de una ubicación que mienta; el navegador cierra la sesión.
      alSesionVencida();
      return { tipo: 'sesionVencida' };
    }
    return { tipo: 'error', mensaje: error.message };
  }
  return {
    tipo: 'error',
    mensaje: error instanceof ErrorSinConexion ? error.message : 'sin conexión',
  };
}
