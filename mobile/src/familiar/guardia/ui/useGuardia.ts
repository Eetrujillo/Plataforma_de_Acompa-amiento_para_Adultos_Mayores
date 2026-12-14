import { useCallback, useEffect, useState } from 'react';
import type { Almacen } from '../../../compartido/almacen/almacen';
import type {
  AvisoDispositivo,
  AvisoSos,
  PuertoRealtime,
} from '../../../compartido/realtime/puertoRealtime';
import type { NotificadorGuardia } from '../datos/puertoNotificadorGuardia';
import { fijarGuardia, guardiaPersistida } from '../datos/estadoGuardia';
import { notificacionDeGuardia } from '../dominio/notificacionDeGuardia';

/**
 * Gancho del modo guardia (T3 · S5). El interruptor vive en el centro de
 * alertas y el gancho lleva el estado: se PERSISTE en el almacén (S4, MMKV
 * — clave `CLAVES.guardiaActiva`), y mientras está activa se suscribe al
 * canal realtime y muestra con el notificador lo que el dominio puro
 * decide (S3).
 *
 * El gancho es UNO de los dos oyentes de la guardia viva: el otro es la
 * tarea del servicio (`datos/tareaGuardia.ts`), que notifica con el árbol
 * de React muerto. El adaptador real no repite el mismo aviso (identidad
 * del dominio), así que los dos oyentes no duplican notificaciones.
 *
 * Inyectable por parámetros — realtime, almacén y notificador — igual que
 * el resto de los ganchos del repo: en jest van dobles, en la app la
 * composición (`familiar/navegador/composicion.ts`) ata los reales.
 *
 * `habilitado` (por defecto `true`) dice si el panel del familiar está
 * delante: el gancho vive en la raíz y la suscripción sólo se mantiene con
 * el panel montado; al salir se da de baja SIN apagar el servicio (el
 * apagado real es del cierre de sesión, S4).
 */

export interface PuertosGuardia {
  realtime: PuertoRealtime;
  almacen: Almacen;
  notificador: NotificadorGuardia;
}

export interface Guardia {
  activa: boolean;
  /** S6: el permiso de notificaciones se negó; el interruptor lo dice. */
  permisoDenegado: boolean;
  /** S5: el interruptor. Persiste, arranca o detiene el servicio y ajusta la escucha. */
  alternar(): Promise<void>;
}

export function useGuardia(puertos: PuertosGuardia, habilitado: boolean = true): Guardia {
  const { realtime, almacen, notificador } = puertos;
  // S4: el estado inicial viene del almacén — al abrir la app se reanuda
  // si quedó activa.
  const [activa, setActiva] = useState<boolean>(() => guardiaPersistida(almacen));
  const [permisoDenegado, setPermisoDenegado] = useState(false);

  // Mientras la guardia está activa Y el panel delante, este gancho
  // escucha. El montaje con estado persistido ES la reanudación (S4).
  useEffect(() => {
    if (!activa || !habilitado) {
      return;
    }
    const alSos = (aviso: AvisoSos): void => {
      notificar(notificador, aviso);
    };
    const alDispositivo = (aviso: AvisoDispositivo): void => {
      notificar(notificador, aviso);
    };
    const dejarSos = realtime.suscribirAlSos(alSos);
    const dejarDispositivo = realtime.suscribirAlDispositivo(alDispositivo);
    // La notificación fija se muestra de nuevo al reanudar: si el servicio
    // murió con el proceso, la vuelve a levantar.
    notificador.iniciarGuardia().catch(() => undefined);
    return () => {
      dejarSos();
      dejarDispositivo();
    };
  }, [activa, habilitado, realtime, notificador]);

  const alternar = useCallback(async (): Promise<void> => {
    const nueva = !activa;
    if (nueva) {
      // S6: sin permiso de notificaciones la alerta no se vería — se pide
      // ANTES de encender y no se enciende si el sistema lo niega.
      const permitido = await notificador.pedirPermiso();
      setPermisoDenegado(!permitido);
      if (!permitido) {
        return;
      }
    } else {
      setPermisoDenegado(false);
    }
    // S4: el estado persiste PRIMERO — un cierre de sesión que llegue en
    // el medio siempre encuentra un estado dicho.
    fijarGuardia(almacen, nueva);
    setActiva(nueva);
    if (nueva) {
      // El arranque del servicio y la suscripción los completa el efecto
      // que reacciona al estado — una sola vía, sin doble inicio.
      return;
    }
    await notificador.detenerGuardia();
  }, [activa, almacen, notificador]);

  return { activa, permisoDenegado, alternar };
}

function notificar(
  notificador: NotificadorGuardia,
  aviso: AvisoSos | AvisoDispositivo,
): void {
  const decision = notificacionDeGuardia(aviso);
  if (decision !== null) {
    void notificador.notificarAlerta(decision).catch(() => undefined);
  }
}
