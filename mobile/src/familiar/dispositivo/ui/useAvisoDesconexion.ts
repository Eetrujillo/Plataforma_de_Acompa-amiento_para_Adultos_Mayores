import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  EstadoCanal,
  PuertoRealtime,
} from '../../../compartido/realtime/puertoRealtime';

/**
 * Gancho del aviso de desconexión en el panel del familiar (P24 · T1,
 * HU-028). La regla —umbral inclusivo, sólo perfiles vinculados, sin
 * repetir con `silenceNotifiedAt`— la aplicó el SERVIDOR al leer: acá no se
 * interpreta nada (S1, RG-2); el gancho sólo guarda los avisos no
 * descartados de los eventos `device:disconnected` que el puerto entrega.
 *
 * S3: el descarte es de la VISTA — se quita el aviso del panel y no se
 * persiste nada, porque el servidor ya no repite el aviso y un estado local
 * duplicaría esa regla. Un evento NUEVO del mismo perfil lo vuelve a
 * mostrar. Un perfil pendiente no guarda dos avisos: el evento más nuevo
 * reemplaza al anterior.
 *
 * S4: el estado del canal va en SU pieza separada — la caída del realtime
 * no toca los avisos ni el panel, que sigue leyendo por HTTP. Y S5: el
 * gancho no lee, no escribe ni guarda credenciales; el socket ya está
 * autenticado con el token de la bóveda (RG-3).
 */

/** Un aviso vivo: el sobre del evento, sin ninguna interpretación del cliente. */
export interface AvisoDePerfil {
  seniorId: string;
  lastSeenAt: string;
}

export interface AvisoDesconexionDelPanel {
  avisos: AvisoDePerfil[];
  /** S4: la pieza separada del canal — su caída no toca los avisos. */
  estadoCanal: EstadoCanal;
  /** S3: quita el aviso de la vista; el evento nuevo del perfil lo rearma. */
  descartar(seniorId: string): void;
}

export function useAvisoDesconexion(realtime: PuertoRealtime): AvisoDesconexionDelPanel {
  const [avisos, setAvisos] = useState<AvisoDePerfil[]>([]);
  const [estadoCanal, setEstadoCanal] = useState<EstadoCanal>('conectado');
  const vivo = useRef(true);

  useEffect(() => {
    return () => {
      vivo.current = false;
    };
  }, []);

  // S1: la suscripción vive mientras el panel viva; al desmontar queda dada
  // de baja. La audiencia la calculó el SERVIDOR con los vínculos — el
  // cliente no se suscribe a ninguna sala.
  useEffect(() => {
    const dejarDispositivo = realtime.suscribirAlDispositivo(aviso => {
      if (!vivo.current) {
        return;
      }
      setAvisos(previos => {
        const otros = previos.filter(pendiente => pendiente.seniorId !== aviso.seniorId);
        return [...otros, { seniorId: aviso.seniorId, lastSeenAt: aviso.lastSeenAt }];
      });
    });
    const dejarCanal = realtime.suscribirAlCanal(nuevo => {
      // S4: el estado del canal es informativo — nunca borra un aviso.
      if (vivo.current) {
        setEstadoCanal(nuevo);
      }
    });
    return () => {
      dejarDispositivo();
      dejarCanal();
    };
  }, [realtime]);

  const descartar = useCallback((seniorId: string): void => {
    setAvisos(previos => previos.filter(pendiente => pendiente.seniorId !== seniorId));
  }, []);

  return { avisos, estadoCanal, descartar };
}
