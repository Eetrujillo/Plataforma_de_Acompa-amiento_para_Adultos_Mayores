import notifee, {
  AndroidForegroundServiceType,
  AndroidImportance,
  AuthorizationStatus,
} from '@notifee/react-native';

/**
 * S1/S2/S3/S5: el servicio en primer plano de tipo `location` que mantiene el
 * envío de ubicación vivo con la app en segundo plano o la pantalla apagada.
 *
 * Notifee ya está en el binario (S5): el mismo `ForegroundService` que usa la
 * guardia del familiar se declara en el manifiesto con los tipos
 * `dataSync|location`, y acá se levanta con una notificación PERSISTENTE
 * (S2) — es el precio visible que Android exige para un servicio de tipo
 * ubicación: se apaga al revocar el consentimiento o al cortarse el envío.
 *
 * S3: acá NO se pide `ACCESS_BACKGROUND_LOCATION`: el servicio se arranca con
 * la app visible y Android considera la app «en uso» con un servicio de tipo
 * ubicación, que es lo que mantiene el proceso despierto.
 *
 * Este adaptador NUNCA tumba el envío (S1): si Notifee falla o el permiso de
 * notificaciones se niega, las dos operaciones resuelven sin lanzar y el
 * teléfono sigue enviando con la app abierta, como antes.
 *
 * ⚠️ Este archivo NO se unit-testea contra el módulo nativo: las suites lo
 * reemplazan con `jest.mock('@notifee/react-native')`. Se mantiene delgado —
 * sólo la traducción al API de Notifee, sin lógica de negocio.
 */

/**
 * S1/S2: la TAREA del servicio. Notifee sólo mantiene el servicio en primer
 * plano mientras su tarea devuelva una promesa pendiente: si la tarea no está
 * registrada, la resuelve al instante y Android apaga el servicio. Se registra
 * una sola vez, perezosamente, y devuelve la promesa viva hasta que se detiene.
 */
let tareaRegistrada = false;
let promesaViva: Promise<void> | null = null;
let terminador: (() => void) | null = null;

function asegurarTareaDelServicio(): void {
  if (tareaRegistrada) return;
  tareaRegistrada = true;
  notifee.registerForegroundService(() => {
    if (promesaViva === null) {
      promesaViva = new Promise<void>(resuelta => {
        terminador = resuelta;
      });
    }
    return promesaViva;
  });
}

/** Resuelve la promesa viva: con ella resuelta, Android puede apagar el servicio. */
function soltarTareaDelServicio(): void {
  const resolver = terminador;
  terminador = null;
  promesaViva = null;
  resolver?.();
}

/** Un solo id fijo: iniciar dos veces actualiza la MISMA notificación (S2). */
const ID_NOTIFICACION_UBICACION = 'ubicacion-servicio';

const CANAL_UBICACION = {
  id: 'ubicacion-seguimiento',
  name: 'Ubicación compartida',
  description: 'La notificación fija que mantiene el envío de tu ubicación en segundo plano.',
  // Baja importancia: la notificación fija NO suena ni estorba — es el
  // precio visible del servicio, no una alerta.
  importance: AndroidImportance.LOW,
} as const;

/**
 * S1/S2: levanta el servicio en primer plano de tipo `location` con la
 * notificación persistente. Idempotente: el id es fijo, así que llamarla de
 * nuevo actualiza la misma notificación en vez de duplicarla.
 */
export async function iniciarServicioUbicacion(): Promise<void> {
  try {
    // S1: sin la tarea registrada, el servicio se apagaría solo al instante.
    asegurarTareaDelServicio();
    await notifee.createChannel(CANAL_UBICACION);

    // S6: Android 13+ concede las notificaciones en tiempo de ejecución; el
    // pedido se hace sólo si todavía no están concedidas. Si el usuario
    // niega, la notificación igual se muestra (Android la oculta) y el
    // servicio sigue siendo lo que mantiene el envío vivo.
    const ajustes = await notifee.getNotificationSettings();
    if (ajustes.authorizationStatus !== AuthorizationStatus.AUTHORIZED) {
      await notifee.requestPermission();
    }

    await notifee.displayNotification({
      id: ID_NOTIFICACION_UBICACION,
      title: 'Compartiendo tu ubicación',
      body: 'Tu familiar puede ver dónde estás mientras compartes tu ubicación.',
      android: {
        channelId: CANAL_UBICACION.id,
        asForegroundService: true,
        foregroundServiceTypes: [AndroidForegroundServiceType.FOREGROUND_SERVICE_TYPE_LOCATION],
        ongoing: true,
        pressAction: { id: 'default' },
      },
    });
  } catch {
    // S1: el servicio es un extra para el segundo plano — si Notifee falla o
    // no hay permiso de notificaciones, el envío sigue con la app abierta.
  }
}

/**
 * S2: apaga el servicio en primer plano y retira la notificación fija. El
 * orden — primero el servicio, después la notificación — deja el servicio sin
 * dueño ni rastro.
 */
export async function detenerServicioUbicacion(): Promise<void> {
  try {
    // Primero se suelta la tarea: con la promesa pendiente el servicio no se apaga.
    soltarTareaDelServicio();
    await notifee.stopForegroundService();
    await notifee.cancelNotification(ID_NOTIFICACION_UBICACION);
  } catch {
    // S1: nunca tumba el envío.
  }
}
