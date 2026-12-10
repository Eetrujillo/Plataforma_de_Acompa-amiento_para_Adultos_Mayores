import { useCallback, useEffect, useRef, useState } from 'react';
import { ErrorDelContrato, ErrorSinConexion } from '../../../compartido/http/errores';
import { esRevocacionDeVinculo } from '../../desvinculacion/guardia';
import { INTERVALO_ENVIO_UBICACION_MS, type EstadoEnvio } from '../dominio/envio';
import {
  esMedicion,
  type EstadoPermisoUbicacion,
  type MedidorUbicacion,
  type MedicionUbicacion,
} from '../dominio/medicion';
import type { PuertoUbicacion } from '../datos/repositorioUbicacion';

/**
 * P23 · T2: el envío periódico del punto de seguimiento (S4, S5, S3, S8).
 * El tiempo entra INYECTADO — el programador es el `setTimeout` del sistema
 * en producción y el cronómetro falso en las pruebas —, la cadencia es la
 * constante del dominio y NADA de las coordenadas se persiste ni se loguea
 * (S8): una medición viaja y se olvida.
 *
 * El ciclo (S5): permiso verificado → medición → punto al servidor. Sin
 * permiso NO se mide y el estado lo dice con su acción; sin medición no se
 * inventan coordenadas ni se reusa «la última conocida»; y el `403
 * LOCATION_CONSENT_REQUIRED` del sobre APAGA el envío (S3) — el servidor
 * borró los puntos y cerró el grifo, el teléfono no vuelve a intentarlo
 * hasta que el par del consentimiento vuelva a ser vigente.
 */
export type Programador = (ejecutar: () => void, ms: number) => () => void;

function agendarConTimeout(ejecutar: () => void, ms: number): () => void {
  const id = setTimeout(ejecutar, ms);
  return () => clearTimeout(id);
}

export interface DependenciasEnvio {
  puerto: PuertoUbicacion;
  medidor: MedidorUbicacion;
  seniorId: string;
  /**
   * El par del consentimiento que la pantalla cambia (S3): `true` REANUDA el
   * envío, `false` lo CORTA en el mismo acto, y `null` — la pantalla no ha
   * cambiado nada todavía — deja que el ciclo siga el suyo.
   */
  consentimientoVigente?: boolean | null;
  /** Timer explícito e inyectable: ninguna prueba espera tiempo real. */
  programar?: Programador;
  /** P16a: un 401 del envío dice vínculo muerto — lo atiende el navegador. */
  alRevocar?: ((error: ErrorDelContrato) => void) | undefined;
}

export interface EnvioEnMarcha {
  estado: EstadoEnvio;
  /** S5: pide el permiso del sistema desde una acción visible de la pantalla. */
  habilitarPermiso: () => void;
  /** Corre el ciclo ahora — la cadencia sigue siendo la del intervalo. */
  enviarAhora: () => void;
}

export function useEnvioUbicacion({
  puerto,
  medidor,
  seniorId,
  consentimientoVigente = null,
  programar = agendarConTimeout,
  alRevocar,
}: DependenciasEnvio): EnvioEnMarcha {
  const [estado, setEstado] = useState<EstadoEnvio>({ tipo: 'consultando' });
  const programarRef = useRef(programar);
  programarRef.current = programar;

  const vivoRef = useRef(true);
  /** La época: cada detener/reanudar la sube y mata los ciclos en vuelo (S3). */
  const epocaRef = useRef(0);
  const mandandoRef = useRef(false);
  const canceladoresRef = useRef<Array<() => void>>([]);

  const cortarTimers = useCallback(() => {
    for (const cancelar of canceladoresRef.current) {
      cancelar();
    }
    canceladoresRef.current = [];
  }, []);

  const correrCiclo = useCallback(() => {
    if (mandandoRef.current) {
      return; // un ciclo en vuelo: el siguiente es el que la cadencia agenda
    }
    mandandoRef.current = true;
    const epoca = epocaRef.current;
    const vivo = (): boolean => vivoRef.current && epocaRef.current === epoca;
    const agendarSiguiente = (): void => {
      canceladoresRef.current.push(
        programarRef.current(correrCiclo, INTERVALO_ENVIO_UBICACION_MS),
      );
    };

    /** El ciclo corre en vuelo: la promesa es del ciclo, no del botón — su
     * rechazo ya quedó atrapado adentro. */
    (async () => {
      /** `agendar` queda en `false` en los cortes (S3): ahí no hay siguiente. */
      let agendar = false;
      try {
        let permiso: EstadoPermisoUbicacion;
        try {
          permiso = await medidor.consultarPermiso();
        } catch {
          // Sin dato verificado no se declara «sin permiso» — el estado se
          // queda sin medición y la cadencia reintenta (S5).
          if (vivo()) {
            setEstado({ tipo: 'sinMedicion' });
          }
          agendar = vivo();
          return;
        }
        if (!vivo()) {
          return;
        }
        if (permiso === 'noConcedido') {
          setEstado({ tipo: 'sinPermiso' });
          agendar = true;
          return;
        }

        let medicion: MedicionUbicacion | null = null;
        try {
          medicion = await medidor.medir();
        } catch {
          medicion = null; // sin medición, nunca coordenadas de mentira (S5)
        }
        if (!vivo()) {
          return;
        }
        if (medicion === null || !esMedicion(medicion)) {
          setEstado({ tipo: 'sinMedicion' });
          agendar = true;
          return;
        }

        try {
          // S4: el cuerpo ES el punto — exactamente lo que midió el teléfono.
          await puerto.enviarPunto(seniorId, medicion);
          if (vivo()) {
            setEstado({ tipo: 'activo' });
          }
          agendar = vivo();
        } catch (error: unknown) {
          if (!vivo()) {
            return;
          }
          if (esRevocacionDeVinculo(error)) {
            // P16a: vínculo muerto — el navegador arma la salida y aquí no
            // queda nada intentando enviar con una sesión que ya no sirve.
            alRevocar?.(error);
            setEstado({ tipo: 'sinConsentimiento', frase: null });
            return; // sin siguiente
          }
          if (error instanceof ErrorDelContrato && error.codigo === 'LOCATION_CONSENT_REQUIRED') {
            // S3: el servidor borró los puntos y cerró el grifo. El envío
            // PARA aquí y la pantalla dice que el permiso se fue.
            setEstado({ tipo: 'sinConsentimiento', frase: error.message });
            return; // sin siguiente
          }
          setEstado({
            tipo: 'falla',
            frase:
              error instanceof ErrorDelContrato || error instanceof ErrorSinConexion
                ? error.message
                : new ErrorSinConexion().message,
          });
          agendar = true;
        }
      } finally {
        mandandoRef.current = false;
        if (agendar) {
          agendarSiguiente();
        }
      }
    })();
  }, [puerto, medidor, seniorId, alRevocar]);

  /** S3: cortar el envío en el mismo acto — la época nueva mata el ciclo en
   * vuelo y los timers agendados, y nada vuelve a salir. */
  const detener = useCallback(() => {
    epocaRef.current += 1;
    cortarTimers();
    setEstado({ tipo: 'sinConsentimiento', frase: null });
  }, [cortarTimers]);

  /** Reanudar tras un nuevo otorgamiento: el ciclo corre ahora. */
  const reanudar = useCallback(() => {
    epocaRef.current += 1;
    cortarTimers();
    correrCiclo();
  }, [cortarTimers, correrCiclo]);

  const habilitarPermiso = useCallback(() => {
    (async () => {
      try {
        const permiso = await medidor.pedirPermiso();
        if (permiso === 'concedido') {
          correrCiclo();
        }
      } catch {
        // Sin dato verificado no se declara nada: el estado de la banda se
        // queda y el senior puede volver a intentarlo (RG-4).
      }
    })();
  }, [medidor, correrCiclo]);

  useEffect(() => {
    vivoRef.current = true;
    // El arranque corre con un tick de tamaño 0 — el mismo patrón del SOS.
    const cancelarArranque = programarRef.current(() => {
      if (vivoRef.current) {
        correrCiclo();
      }
    }, 0);
    return () => {
      vivoRef.current = false;
      cancelarArranque();
      cortarTimers();
    };
  }, [correrCiclo, cortarTimers]);

  useEffect(() => {
    if (consentimientoVigente === true) {
      reanudar();
    } else if (consentimientoVigente === false) {
      detener();
    }
    // `null` es «la pantalla no cambió nada todavía»: el ciclo sigue el suyo.
  }, [consentimientoVigente, reanudar, detener]);

  return { estado, habilitarPermiso, enviarAhora: correrCiclo };
}
