import { useCallback, useEffect, useRef, useState } from 'react';
import { ErrorDelContrato, ErrorSinConexion } from '../../../compartido/http/errores';
import { esRevocacionDeVinculo } from '../../desvinculacion/guardia';
import {
  INTERVALO_QUIETO_MS,
  intervaloParaSiguienteEnvio,
  type EstadoEnvio,
} from '../dominio/envio';
import {
  esMedicion,
  type EstadoPermisoUbicacion,
  type MedidorUbicacion,
  type MedicionUbicacion,
} from '../dominio/medicion';
import type { PuertoUbicacion } from '../datos/repositorioUbicacion';
import { detenerServicioUbicacion, iniciarServicioUbicacion } from '../datos/servicioUbicacion';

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
 *
 * S5: la cadencia es ADAPTATIVA y la decide el dominio
 * (`intervaloParaSiguienteEnvio`): después de CADA envío se programa el
 * siguiente ciclo a 5 minutos si el adulto mayor se movió más de 100 m desde
 * el último punto enviado, o a 20 minutos en cualquier otro caso (primer
 * punto, o no se movió lo suficiente). Cada ciclo mide y envía: ya no se salta
 * ningún envío. Cuando no hay referencia — fallo del envío, sin medición, sin
 * permiso, o el corte/reanudación del consentimiento — la referencia del punto
 * anterior se borra y el próximo ciclo espera los 20 minutos de «quieto».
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
  /** S5: el último punto que el servidor aceptó (201) en esta ventana de
   * consentimiento, o `null` cuando no hay referencia con la que comparar el
   * movimiento — el próximo intervalo será entonces el de «quieto». */
  const ultimoEnviadoRef = useRef<MedicionUbicacion | null>(null);
  /** S1/S2: el servicio en primer plano está encendido. Evita volver a
   * levantarlo en cada ciclo: el estado del envío cambia poco. */
  const servicioEncendidoRef = useRef(false);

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
    const agendarSiguiente = (intervalo: number): void => {
      canceladoresRef.current.push(programarRef.current(correrCiclo, intervalo));
    };

    /** El ciclo corre en vuelo: la promesa es del ciclo, no del botón — su
     * rechazo ya quedó atrapado adentro. */
    (async () => {
      /** `agendar` queda en `false` en los cortes (S3): ahí no hay siguiente. */
      let agendar = false;
      /** S5: sin medición previa con la que comparar, la cadencia es la de
       * quieto; sólo un envío con movimiento la acorta. */
      let intervalo = INTERVALO_QUIETO_MS;
      try {
        let permiso: EstadoPermisoUbicacion;
        try {
          permiso = await medidor.consultarPermiso();
        } catch {
          // Sin dato verificado no se declara «sin permiso» — el estado se
          // queda sin medición y la cadencia reintenta (S5) desde quieto.
          ultimoEnviadoRef.current = null;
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
          // S5: sin medición no hay referencia — la cadencia vuelve a la de
          // quieto.
          ultimoEnviadoRef.current = null;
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
          // S5: no hubo medición — sin referencia, el próximo intervalo es el
          // de quieto.
          ultimoEnviadoRef.current = null;
          setEstado({ tipo: 'sinMedicion' });
          agendar = true;
          return;
        }

        const anterior = ultimoEnviadoRef.current;

        try {
          // S4: el cuerpo ES el punto — exactamente lo que midió el teléfono.
          await puerto.enviarPunto(seniorId, medicion);
          if (vivo()) {
            // S5: el próximo intervalo se decide con el punto anterior y el
            // que acaba de salir bien — más de 100 m → 5 min, si no → 20 min.
            intervalo = intervaloParaSiguienteEnvio(anterior, medicion);
            ultimoEnviadoRef.current = medicion;
            setEstado({ tipo: 'activo' });
          }
          agendar = vivo();
        } catch (error: unknown) {
          if (!vivo()) {
            return;
          }
          // S5: un envío fallido no deja un punto viejo como referencia — el
          // próximo intervalo vuelve a ser el de quieto.
          ultimoEnviadoRef.current = null;
          intervalo = INTERVALO_QUIETO_MS;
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
          agendarSiguiente(intervalo);
        }
      }
    })();
  }, [puerto, medidor, seniorId, alRevocar]);

  /** S3: cortar el envío en el mismo acto — la época nueva mata el ciclo en
   * vuelo y los timers agendados, y nada vuelve a salir. */
  const detener = useCallback(() => {
    epocaRef.current += 1;
    cortarTimers();
    // S5: el servidor borró los puntos y cerró el grifo — no queda punto
    // anterior como referencia.
    ultimoEnviadoRef.current = null;
    setEstado({ tipo: 'sinConsentimiento', frase: null });
  }, [cortarTimers]);

  /** Reanudar tras un nuevo otorgamiento: el ciclo corre ahora. */
  const reanudar = useCallback(() => {
    epocaRef.current += 1;
    cortarTimers();
    // S5: un consentimiento nuevo es un envío nuevo — sin referencia, el
    // primer punto sale siempre y su cadencia vuelve a ser la de quieto.
    ultimoEnviadoRef.current = null;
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

  /**
   * S1/S2: el servicio en primer plano de tipo `location` mantiene el envío
   * vivo con la app en segundo plano y su notificación fija es el aviso
   * persistente del adulto mayor. Se enciende cuando el envío queda ACTIVO
   * — consentimiento vigente, permiso concedido y ciclo corriendo — y se apaga
   * cuando se corta: sin consentimiento (revocado, 403, 401) o sin permiso.
   * La falla puntual de red no lo apaga: el ciclo sigue y el próximo intento
   * necesita el proceso despierto. Se reacciona al TIPO de estado, no a cada
   * render ni a cada ciclo, y el guardia evita reencender o apagar de más.
   */
  const tipoEstado = estado.tipo;
  useEffect(() => {
    if (tipoEstado === 'activo') {
      if (!servicioEncendidoRef.current) {
        servicioEncendidoRef.current = true;
        void iniciarServicioUbicacion();
      }
      return;
    }
    if (tipoEstado === 'sinPermiso' || tipoEstado === 'sinConsentimiento') {
      if (servicioEncendidoRef.current) {
        servicioEncendidoRef.current = false;
        void detenerServicioUbicacion();
      }
    }
  }, [tipoEstado]);

  /** S2: al desmontar el hook, el servicio en primer plano se apaga con él. */
  useEffect(() => {
    return () => {
      if (servicioEncendidoRef.current) {
        servicioEncendidoRef.current = false;
        void detenerServicioUbicacion();
      }
    };
  }, []);

  return { estado, habilitarPermiso, enviarAhora: correrCiclo };
}
