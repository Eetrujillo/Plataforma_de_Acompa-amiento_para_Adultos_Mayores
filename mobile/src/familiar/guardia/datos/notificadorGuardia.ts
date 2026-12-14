import notifee, { AndroidImportance, AuthorizationStatus } from '@notifee/react-native';

import type {
  NotificacionDeAlerta,
  NotificadorGuardia,
  TareaDeGuardia,
} from './puertoNotificadorGuardia';

/**
 * Adaptador Notifee del modo guardia (T2): foreground service + canales
 * Android. La lógica de la guardia — qué se notifica y cuándo — vive en el
 * dominio y la tarea; este archivo NO se unit-testea en el runner (importa
 * el módulo nativo) y por eso se mantiene delgado: sólo traduce al API de
 * Notifee, igual que el adaptador de recordatorios del binario adulto.
 *
 * Sin Android instalado (no hay Java ni SDK en esta máquina) tampoco está
 * verificado en un dispositivo: la verificación del manifest y del build
 * es de T4, en la rama.
 */

/** El id de la notificación FIJA de la guardia: uno solo, se cancela por id. */
const ID_NOTIFICACION_GUARDIA = 'guardia-fija';

const CANAL_GUARDIA = {
  id: 'guardia-canal',
  name: 'Acompañamiento en guardia',
  description: 'La notificación fija que mantiene la escucha de emergencias viva.',
  // Baja importancia: la notificación fija NO suena ni estorba — es el
  // precio visible del modo guardia, no una alerta.
  importance: AndroidImportance.LOW,
} as const;

const CANAL_ALERTAS = {
  id: 'alertas-guardia',
  name: 'Alertas de emergencia',
  description: 'Avisos inmediatos de una emergencia o de un teléfono que dejó de reportar.',
  // Alta importancia: un SOS suena AL INSTANTE aunque la app esté en
  // segundo plano (S2).
  importance: AndroidImportance.HIGH,
} as const;

/** Ventana en la que un mismo aviso con la misma identidad no se repite. */
const VENTANA_DE_REPETICION_MS = 60_000;

export function crearNotificadorGuardia(): NotificadorGuardia {
  // Los canales se crean una sola vez y se reutiliza la promesa si dos
  // avisos aterrizan en el mismo tick.
  let canalesListos: Promise<void> | null = null;
  const asegurarCanales = (): Promise<void> => {
    canalesListos ??= Promise.all([
      notifee.createChannel(CANAL_GUARDIA),
      notifee.createChannel(CANAL_ALERTAS),
    ]).then(() => undefined);
    return canalesListos;
  };

  // Las identidades notificadas en la guardia en marcha: el gancho del
  // panel y la tarea del servicio son DOS oyentes del mismo canal, y el
  // mismo aviso no puede sonar dos veces. Se vacía al arrancar o apagar.
  const notificadas = new Map<string, number>();

  function estaNotificada(identidad: string): boolean {
    const ahora = Date.now();
    for (const [clave, instante] of notificadas) {
      if (ahora - instante > VENTANA_DE_REPETICION_MS) {
        notificadas.delete(clave);
      }
    }
    return notificadas.has(identidad);
  }

  return {
    async pedirPermiso(): Promise<boolean> {
      // S6: Android 13+ concede las notificaciones en tiempo de ejecución;
      // Android viejo las concede al instalar y el pedido no molesta.
      const ajustes = await notifee.requestPermission();
      return ajustes.authorizationStatus === AuthorizationStatus.AUTHORIZED;
    },

    registrarTarea(tarea: TareaDeGuardia): void {
      // S6: la tarea vive a nivel de módulo — se registra en
      // `mobile/index.familiar.js` con el notificador de la composición.
      notifee.registerForegroundService(() => tarea());
    },

    async iniciarGuardia(): Promise<void> {
      await asegurarCanales();
      notificadas.clear();
      // S2: la notificación fija («Acompañamiento en guardia») es la que
      // mantiene el servicio — y el canal realtime — vivo en segundo
      // plano. `asForegroundService` es la que arranca el servicio y con
      // él la tarea registrada.
      await notifee.displayNotification({
        id: ID_NOTIFICACION_GUARDIA,
        title: 'Acompañamiento en guardia',
        body: 'Estamos atentos a las emergencias de tus adultos mayores.',
        android: {
          channelId: CANAL_GUARDIA.id,
          asForegroundService: true,
          ongoing: true,
          pressAction: { id: 'default' },
        },
      });
    },

    async detenerGuardia(): Promise<void> {
      notificadas.clear();
      // Primero se detiene el servicio; después se retira la notificación
      // fija (S4). El orden deja el servicio sin dueño ni rastro.
      await notifee.stopForegroundService();
      await notifee.cancelNotification(ID_NOTIFICACION_GUARDIA);
    },

    async notificarAlerta(notificacion: NotificacionDeAlerta): Promise<void> {
      if (estaNotificada(notificacion.identidad)) {
        return;
      }
      notificadas.set(notificacion.identidad, Date.now());
      await asegurarCanales();
      // S3: canal de ALTA importancia — suena al instante.
      await notifee.displayNotification({
        id: notificacion.identidad,
        title: notificacion.titulo,
        body: notificacion.cuerpo,
        android: {
          channelId: CANAL_ALERTAS.id,
          pressAction: { id: 'default' },
        },
      });
    },
  };
}
