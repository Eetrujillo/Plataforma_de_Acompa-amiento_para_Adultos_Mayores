/**
 * S1/S2/S3/S5: el adaptador Notifee del servicio en primer plano de tipo
 * ubicación. El módulo nativo se reemplaza por un doble — el runner no tiene
 * Android — y lo que se comprueba es la traducción al API de Notifee: la
 * notificación fija de tipo `location`, el permiso pedido sólo si hace falta,
 * el mismo id siempre y que ningún fallo del servicio tumbe el envío.
 */

jest.mock('@notifee/react-native', () => ({
  __esModule: true,
  default: {
    createChannel: jest.fn(() => Promise.resolve('canal')),
    getNotificationSettings: jest.fn(() =>
      Promise.resolve({ authorizationStatus: 1, android: { alarm: 1 } }),
    ),
    requestPermission: jest.fn(() =>
      Promise.resolve({ authorizationStatus: 1, android: { alarm: 1 } }),
    ),
    displayNotification: jest.fn(() => Promise.resolve()),
    stopForegroundService: jest.fn(() => Promise.resolve()),
    registerForegroundService: jest.fn(),
    cancelNotification: jest.fn(() => Promise.resolve()),
  },
  AndroidImportance: { LOW: 2, HIGH: 4 },
  AuthorizationStatus: { NOT_DETERMINED: 0, DENIED: 0, AUTHORIZED: 1 },
  AndroidForegroundServiceType: { FOREGROUND_SERVICE_TYPE_LOCATION: 8 },
}));

import notifee, {
  AndroidForegroundServiceType,
  AndroidImportance,
  AuthorizationStatus,
} from '@notifee/react-native';
import { detenerServicioUbicacion, iniciarServicioUbicacion } from '../servicioUbicacion';

interface DobleDeNotifee {
  createChannel: jest.Mock;
  getNotificationSettings: jest.Mock;
  requestPermission: jest.Mock;
  displayNotification: jest.Mock;
  stopForegroundService: jest.Mock;
  cancelNotification: jest.Mock;
}

const doble = notifee as unknown as DobleDeNotifee;

function argumentoDe(mock: jest.Mock, indice = 0): unknown {
  const llamada = mock.mock.calls[indice] as unknown[] | undefined;
  if (llamada === undefined) {
    throw new Error(`no hubo llamada ${indice}`);
  }
  return llamada[0];
}

function notificacion(indice = 0): {
  id?: string;
  title?: string;
  body?: string;
  android?: {
    channelId?: string;
    asForegroundService?: boolean;
    ongoing?: boolean;
    pressAction?: { id: string };
    foregroundServiceTypes?: AndroidForegroundServiceType[];
  };
} {
  return argumentoDe(doble.displayNotification, indice) as {
    id?: string;
    title?: string;
    body?: string;
    android?: {
      channelId?: string;
      asForegroundService?: boolean;
      ongoing?: boolean;
      pressAction?: { id: string };
      foregroundServiceTypes?: AndroidForegroundServiceType[];
    };
  };
}

beforeEach(() => {
  jest.clearAllMocks();
  doble.createChannel.mockResolvedValue('canal');
  doble.getNotificationSettings.mockResolvedValue({
    authorizationStatus: AuthorizationStatus.AUTHORIZED,
    android: { alarm: 1 },
  });
  doble.requestPermission.mockResolvedValue({
    authorizationStatus: AuthorizationStatus.AUTHORIZED,
    android: { alarm: 1 },
  });
  doble.displayNotification.mockResolvedValue(undefined);
  doble.stopForegroundService.mockResolvedValue(undefined);
  doble.cancelNotification.mockResolvedValue(undefined);
});

describe('servicioUbicacion · el servicio en primer plano de tipo ubicación (S1, S2)', () => {
  it('crea el canal de baja importancia y muestra la notificación persistente del servicio', async () => {
    await iniciarServicioUbicacion();

    expect(doble.createChannel).toHaveBeenCalledTimes(1);
    expect(argumentoDe(doble.createChannel)).toEqual(
      expect.objectContaining({ importance: AndroidImportance.LOW }),
    );

    expect(doble.displayNotification).toHaveBeenCalledTimes(1);
    const enviada = notificacion();
    expect(enviada.title).toBe('Compartiendo tu ubicación');
    expect(enviada.body ?? '').toMatch(/familiar/i);
    expect(enviada.android?.asForegroundService).toBe(true);
    expect(enviada.android?.ongoing).toBe(true);
    expect(enviada.android?.pressAction).toEqual({ id: 'default' });
    expect(enviada.android?.foregroundServiceTypes).toEqual([
      AndroidForegroundServiceType.FOREGROUND_SERVICE_TYPE_LOCATION,
    ]);
    expect(enviada.android?.channelId).toBe(
      (argumentoDe(doble.createChannel) as { id: string }).id,
    );
  });

  it('pide el permiso de notificaciones sólo si no está concedido', async () => {
    await iniciarServicioUbicacion();
    expect(doble.requestPermission).not.toHaveBeenCalled();

    jest.clearAllMocks();
    doble.getNotificationSettings.mockResolvedValue({
      authorizationStatus: AuthorizationStatus.DENIED,
      android: { alarm: 1 },
    });
    await iniciarServicioUbicacion();
    expect(doble.requestPermission).toHaveBeenCalledTimes(1);
  });

  it('es idempotente: dos llamadas usan el mismo id de notificación', async () => {
    await iniciarServicioUbicacion();
    await iniciarServicioUbicacion();

    expect(doble.displayNotification).toHaveBeenCalledTimes(2);
    const primera = notificacion(0).id;
    expect(primera).toBeDefined();
    expect(notificacion(1).id).toBe(primera);
  });

  it('detener apaga el servicio en primer plano y retira esa notificación', async () => {
    await iniciarServicioUbicacion();
    const id = notificacion().id;

    await detenerServicioUbicacion();

    expect(doble.stopForegroundService).toHaveBeenCalledTimes(1);
    expect(doble.cancelNotification).toHaveBeenCalledWith(id);
  });
});

describe('servicioUbicacion · el servicio nunca rompe el envío (S1)', () => {
  it('si notifee no puede mostrar la notificación, iniciar resuelve sin lanzar', async () => {
    doble.displayNotification.mockRejectedValue(new Error('el servicio no arrancó'));
    await expect(iniciarServicioUbicacion()).resolves.toBeUndefined();
  });

  it('si el canal o el permiso fallan, iniciar resuelve sin lanzar', async () => {
    doble.createChannel.mockRejectedValue(new Error('sin canal'));
    await expect(iniciarServicioUbicacion()).resolves.toBeUndefined();

    jest.clearAllMocks();
    doble.createChannel.mockResolvedValue('canal');
    doble.getNotificationSettings.mockRejectedValue(new Error('sin ajustes'));
    await expect(iniciarServicioUbicacion()).resolves.toBeUndefined();
  });

  it('con el permiso de notificaciones negado, iniciar resuelve sin lanzar', async () => {
    doble.getNotificationSettings.mockResolvedValue({
      authorizationStatus: AuthorizationStatus.DENIED,
      android: { alarm: 1 },
    });
    doble.requestPermission.mockResolvedValue({
      authorizationStatus: AuthorizationStatus.DENIED,
      android: { alarm: 1 },
    });
    await expect(iniciarServicioUbicacion()).resolves.toBeUndefined();
  });

  it('si detener falla, resuelve sin lanzar', async () => {
    doble.stopForegroundService.mockRejectedValue(new Error('no había servicio'));
    await expect(detenerServicioUbicacion()).resolves.toBeUndefined();
  });
});
