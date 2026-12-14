import { useCallback, useEffect, useRef, useState } from 'react';
import { ErrorDelContrato, ErrorSinConexion } from '../../../compartido/http/errores';
import type {
  AlertaSos,
  EstadoCanal,
  PuertoRealtime,
} from '../../../compartido/realtime/puertoRealtime';
import type { PuertoSos } from '../datos/puertoSos';

/**
 * Gancho del centro de alertas en el panel del familiar (P22 · HU-026). El
 * HTTP es la VERDAD y el canal ACELERA (S2, D3 de `docs/sos-api.md`): el
 * montaje lee `GET …/sos`, la suscripción aplica lo que el servidor emite —
 * `activated` la muestra al instante, `attended` la deja de mostrar — y
 * «Actualizar» vuelve a leer al servidor a pedido.
 *
 * S3: la caída del canal NO rompe la pantalla ni borra lo que ya leyó — el
 * aviso de emergencia no puede depender de un socket vivo —, así que el
 * estado del canal va en SU pieza separada y la lectura por HTTP sigue
 * siendo la fuente.
 *
 * S4: el «Atendida» manda el POST sin cuerpo y muestra EL SOBRE que llega
 * — la alerta que el servidor dice cerrada, nunca un estado inventado en
 * el cliente. Un 401 avisa al navegador (S12); el error tiene UNA salida
 * (RG-4) con SU mensaje del sobre (RG-2, el `404` uniforme de S5).
 */
export type EstadoCentro =
  | { tipo: 'cargando' }
  | {
      tipo: 'exito';
      /** LA alerta abierta del servidor, o `null` sin emergencia (S1). */
      alerta: AlertaSos | null;
      /** El aviso del cierre: llegó por el canal o por el sobre del attend. */
      aviso?: 'alertaAtendida';
    }
  | { tipo: 'error'; mensaje: string }
  | { tipo: 'sesionVencida' };

export interface PuertosCentroAlertas {
  seniorId: string;
  sos: PuertoSos;
  realtime: PuertoRealtime;
  /** S12: el navegador limpia la bóveda del cuidador y vuelve al login. */
  alSesionVencida(): void | Promise<void>;
}

export interface CentroAlertas {
  estado: EstadoCentro;
  /** S3: la pieza separada del canal — su caída no toca la alerta. */
  estadoCanal: EstadoCanal;
  /** D3: releer la abierta al servidor — el canal acelera, no reemplaza. */
  recargar(): void;
  /** S4: el «Atendida» — POST sin cuerpo, el sobre decide. */
  atender(): Promise<void>;
}

export function useCentroAlertas(puertos: PuertosCentroAlertas): CentroAlertas {
  const { seniorId, sos, realtime, alSesionVencida } = puertos;
  const [estado, setEstado] = useState<EstadoCentro>({ tipo: 'cargando' });
  const [estadoCanal, setEstadoCanal] = useState<EstadoCanal>('reconectando');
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
      // S1: `{ alert: null }` es éxito — «sin emergencia» es un estado
      // normal, no un error.
      const sobre = await sos.leerAbierta(seniorId);
      if (vivo.current) {
        setEstado({ tipo: 'exito', alerta: sobre.alert });
      }
    } catch (error) {
      if (vivo.current) {
        setEstado(estadoDeError(error, alSesionVencida));
      }
    } finally {
      enVuelo.current = false;
    }
  }, [seniorId, sos, alSesionVencida]);

  useEffect(() => {
    cargar();
  }, [cargar]);

  // S2: la suscripción vive mientras la pantalla viva; al desmontar queda
  // dada de baja. La audiencia la calculó el SERVIDOR con los vínculos —
  // el cliente no se suscribe a ninguna sala.
  useEffect(() => {
    const dejarSos = realtime.suscribirAlSos(aviso => {
      if (!vivo.current) {
        return;
      }
      if (aviso.kind === 'activated') {
        setEstado({ tipo: 'exito', alerta: aviso.alert });
        return;
      }
      // S2: `attended` — la pantalla DEJA de mostrarla; el aviso es del
      // sobre, no una deducción local.
      setEstado({ tipo: 'exito', alerta: null, aviso: 'alertaAtendida' });
    });
    const dejarCanal = realtime.suscribirAlCanal(nuevo => {
      // S3: el estado del canal es informativo — nunca borra la lectura.
      if (vivo.current) {
        setEstadoCanal(nuevo);
      }
    });
    return () => {
      dejarSos();
      dejarCanal();
    };
  }, [realtime]);

  const atender = useCallback(async (): Promise<void> => {
    if (enVuelo.current) {
      return;
    }
    enVuelo.current = true;
    try {
      // S4: el sobre que llega decide — nada se marca a mano antes.
      const sobre = await sos.atender(seniorId);
      if (!vivo.current) {
        return;
      }
      if (sobre.alert === null) {
        // S2: «no había nada que atender» es el mismo estado normal del
        // GET — «sin emergencia» sin aviso inventado.
        setEstado({ tipo: 'exito', alerta: null });
        return;
      }
      if (sobre.alert.status === 'ATTENDED') {
        setEstado({ tipo: 'exito', alerta: null, aviso: 'alertaAtendida' });
        return;
      }
      setEstado({ tipo: 'exito', alerta: sobre.alert });
    } catch (error) {
      if (vivo.current) {
        setEstado(estadoDeError(error, alSesionVencida));
      }
    } finally {
      enVuelo.current = false;
    }
  }, [seniorId, sos, alSesionVencida]);

  return {
    estado,
    estadoCanal,
    recargar: () => {
      cargar();
    },
    atender,
  };
}

/** RG-2: el mensaje es el del sobre — el `404 SENIOR_NOT_FOUND` incluido. */
function estadoDeError(
  error: unknown,
  alSesionVencida: () => void | Promise<void>,
): EstadoCentro {
  if (error instanceof ErrorDelContrato) {
    if (error.estado === 401) {
      // S12: nada de un centro que mienta; el navegador cierra la sesión.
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
