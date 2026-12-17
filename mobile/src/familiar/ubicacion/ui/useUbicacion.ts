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
 * S4: la pantalla se refresca SOLA cada 30 segundos mientras está abierta,
 * con la misma recarga del botón manual y sin apilar pedidos.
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

/**
 * S4: mientras la pantalla de ubicación del familiar está abierta, la lectura
 * del día se refresca SOLA cada 30 segundos, además del refresco manual. El
 * intervalo es esta constante nombrada, nunca un número suelto en el
 * temporizador.
 */
export const INTERVALO_REFRESCO_UBICACION_MS = 30_000;

/** S4: el temporizador es INYECTABLE — `setTimeout` en producción, falso en
 * las pruebas, igual que el envío del adulto mayor. */
export type Programador = (ejecutar: () => void, ms: number) => () => void;

function agendarConTimeout(ejecutar: () => void, ms: number): () => void {
  const id = setTimeout(ejecutar, ms);
  return () => clearTimeout(id);
}

export interface PuertosUbicacion {
  seniorId: string;
  ubicacion: PuertoUbicacion;
  /** S12: el navegador limpia la bóveda del cuidador y vuelve al login. */
  alSesionVencida(): void | Promise<void>;
  /** S4: timer explícito e inyectable — ninguna prueba espera 30 s reales. */
  programar?: Programador;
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
  const { seniorId, ubicacion, alSesionVencida, programar = agendarConTimeout } = puertos;
  const [estado, setEstado] = useState<EstadoUbicacion>({ tipo: 'cargando' });
  const vivo = useRef(true);
  /** La lectura EN VUELO, no un booleano: una recarga que llega mientras
   * tanto ESPERA a esta promesa en lugar de apilar un pedido nuevo (S4). */
  const enVuelo = useRef<Promise<void> | null>(null);
  /** El día que se pidió: `undefined` es «el hoy del perfil», no una fecha. */
  const diaPedido = useRef<string | undefined>(undefined);
  const programarRef = useRef(programar);
  programarRef.current = programar;

  useEffect(() => {
    return () => {
      vivo.current = false;
    };
  }, []);

  const cargar = useCallback(
    (dia: string | undefined): Promise<void> => {
      const enCurso = enVuelo.current;
      if (enCurso !== null) {
        // S4: la relectura que llega con una lectura en curso no apila —
        // espera a la que ya salió.
        return enCurso;
      }
      // La MARCA se toma ANTES de que el cuerpo asíncrono pueda terminar:
      // así el `finally` la suelta cuando corresponde y nunca queda una
      // lectura «en vuelo» fantasma.
      let soltar: () => void = () => {};
      const marca = new Promise<void>(resolver => {
        soltar = resolver;
      });
      enVuelo.current = marca;
      void (async () => {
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
          enVuelo.current = null;
          soltar();
        }
      })();
      return marca;
    },
    [seniorId, ubicacion, alSesionVencida],
  );

  useEffect(() => {
    cargar(undefined);
  }, [cargar]);

  // S4: el refresco periódico. Cada turno se agenda DESPUÉS de que la
  // recarga anterior terminó — nunca `setInterval` a ciegas, nunca dos
  // pedidos apilados — y el temporizador pendiente se cancela al desmontar
  // (o si el gancho deja de estar suscrito): después no sale nada más.
  useEffect(() => {
    let cancelado = false;
    let cancelarEspera: (() => void) | null = null;

    const programarSiguiente = (): void => {
      if (cancelado) {
        return;
      }
      cancelarEspera = programarRef.current(() => {
        cancelarEspera = null;
        if (cancelado) {
          return;
        }
        // S4: la MISMA recarga del botón manual, sobre el día activo.
        void cargar(diaPedido.current).finally(() => {
          programarSiguiente();
        });
      }, INTERVALO_REFRESCO_UBICACION_MS);
    };

    programarSiguiente();

    return () => {
      cancelado = true;
      cancelarEspera?.();
      cancelarEspera = null;
    };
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
