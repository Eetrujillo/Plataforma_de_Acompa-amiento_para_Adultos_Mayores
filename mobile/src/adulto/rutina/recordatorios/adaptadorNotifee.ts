import notifee, {
  AlarmType,
  AndroidImportance,
  AndroidNotificationSetting,
  AuthorizationStatus,
  TriggerType,
} from '@notifee/react-native';

import type {
  EstadoPermisos,
  NotificadorRecordatorios,
} from './puertoNotificador';

/**
 * Adaptador Notifee del puerto de recordatorios (S4/S5).
 *
 * ⚠️ Este archivo NO se unit-testea en el runner y es deliberado: importa el
 * módulo nativo, que no existe ahí. Por eso se mantiene delgado — nada de
 * lógica de negocio, sólo la traducción al API de Notifee — y toda regla
 * comprobable vive en el planificador y el puerto, que sí se testean.
 * Sin Android instalado (no hay Java ni SDK en esta máquina), tampoco está
 * verificado en un dispositivo: ver el veredicto de T5 en
 * odd/tasks/hu-018-rutina-dia.md.
 */

const ID_CANAL_DE_RECORDATORIOS = 'recordatorios-rutina';

/**
 * Canal de alta importancia: en Android, un recordatorio de rutina que suena
 * en silencio no es un recordatorio. La descripción la ve sólo el usuario en
 * los ajustes del sistema, por eso es una frase completa.
 */
const CANAL = {
  id: ID_CANAL_DE_RECORDATORIOS,
  name: 'Recordatorios',
  description: 'Avisos de tus actividades de hoy, con o sin internet.',
  importance: AndroidImportance.HIGH,
} as const;

function aEstado(ajustes: { authorizationStatus: AuthorizationStatus; android: { alarm: AndroidNotificationSetting } }): EstadoPermisos {
  const notificaciones =
    ajustes.authorizationStatus === AuthorizationStatus.AUTHORIZED
      ? 'concedido'
      : 'noConcedido';

  // S5: el estado de alarmas exactas se LEE del sistema, no se presume. Con
  // Android < 12 la compuerta no existe (NOT_SUPPORTED): sin permiso que pedir.
  const alarmasExactas =
    ajustes.android.alarm === AndroidNotificationSetting.ENABLED
      ? 'concedido'
      : ajustes.android.alarm === AndroidNotificationSetting.DISABLED
        ? 'noConcedido'
        : 'noRequerido';

  return { notificaciones, alarmasExactas };
}

export function crearNotificadorRecordatorios(): NotificadorRecordatorios {
  // El estado verificado de la última consulta decide si cabe la alarma
  // exacta. `programar` no vuelve a preguntar el sistema por cada aviso.
  let alarmaExactaHabilitada = false;

  // El canal se crea una sola vez y se reutiliza la promesa si dos avisos
  // aterrizan en el mismo tick.
  let canalListo: Promise<void> | null = null;
  const asegurarCanal = (): Promise<void> => {
    canalListo ??= notifee
      .createChannel(CANAL)
      .then(() => undefined);
    return canalListo;
  };

  return {
    async consultar(): Promise<EstadoPermisos> {
      const ajustes = await notifee.getNotificationSettings();
      const estado = aEstado(ajustes);
      alarmaExactaHabilitada = estado.alarmasExactas === 'concedido';
      return estado;
    },

    async pedir(): Promise<EstadoPermisos> {
      // En Android esto abre el diálogo de POST_NOTIFICATIONS (API 33+); en
      // versiones previas no hay diálogo y el estado llega concedido.
      const ajustes = await notifee.requestPermission();
      const estado = aEstado(ajustes);
      alarmaExactaHabilitada = estado.alarmasExactas === 'concedido';
      return estado;
    },

    async programar(recordatorio) {
      await asegurarCanal();

      // Con la compuerta abierta va por AlarmManager exacto (SET_EXACT): la
      // hora del aviso es una promesa al adulto mayor. Sin ella, Notifee cae a
      // WorkManager, inexacto pero funcional. `openAlarmPermissionSettings`
      // sólo lo llama la composición detrás de una acción visible del usuario.
      const gatillo = {
        type: TriggerType.TIMESTAMP as const,
        timestamp: recordatorio.momento,
        ...(alarmaExactaHabilitada
          ? { alarmManager: { type: AlarmType.SET_EXACT as const } }
          : {}),
      };

      // Sin `smallIcon` a mano: Notifee usa el ícono de la app y no se inventa
      // acá un recurso que no existe todavía.
      await notifee.createTriggerNotification(
        {
          id: recordatorio.id,
          title: recordatorio.solicitud.title,
          body: recordatorio.solicitud.body,
          android: {
            channelId: ID_CANAL_DE_RECORDATORIOS,
            pressAction: { id: 'default' },
          },
        },
        gatillo,
      );
    },

    async cancelarTodo(): Promise<void> {
      // Hoy no hay otro emisor de notificaciones en el binario adulto (el SOS
      // es P14): iniciar por reseteo completo es la operación más simple y
      // determinista. Cuando P14 exista, esto pasa a cancelar por id.
      await notifee.cancelAllNotifications();
    },

    async abrirAjustesAlarma(): Promise<void> {
      await notifee.openAlarmPermissionSettings();
    },
  };
}
