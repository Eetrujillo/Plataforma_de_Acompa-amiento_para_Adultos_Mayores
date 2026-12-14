import {
  crearCanalRealtime,
  type FabricaDeSocket,
  type OpcionesDelCanal,
  type SocketDelCanal,
} from '../canalRealtime';
import { EVENTO_DISPOSITIVO, EVENTO_SOS, type AvisoSos, type EstadoCanal } from '../puertoRealtime';

/**
 * El canal realtime detrás del puerto (P22 · T1): el token de la sesión
 * viaja en el `auth` del handshake (S3) y NUNCA se loguea (S9); los avisos
 * del servidor llegan a los suscriptores tal cual y la baja deja de
 * entregar; un handshake rechazado es el estado `sinCanal` del puerto, no
 * una excepción que reviente a la pantalla (S3). No hay red en los tests:
 * el socket es un doble inyectado por la fábrica de `io`.
 */

const BASE = 'https://backend-de-prueba';
const JWT = 'jwt-del-cuidador';

type SocketFalso = SocketDelCanal & {
  emitir(evento: string, ...argumentos: unknown[]): void;
};

function socketFalso(): SocketFalso {
  const escuchas = new Map<string, Array<(...argumentos: unknown[]) => void>>();
  return {
    on(evento, escucha) {
      const lista = escuchas.get(evento) ?? [];
      lista.push(escucha);
      escuchas.set(evento, lista);
      return undefined;
    },
    off(evento, escucha) {
      escuchas.set(
        evento,
        (escuchas.get(evento) ?? []).filter(actual => actual !== escucha),
      );
      return undefined;
    },
    emitir(evento, ...argumentos) {
      // La copia deja desuscribirse DENTRO de una entrega.
      for (const escucha of [...(escuchas.get(evento) ?? [])]) {
        escucha(...argumentos);
      }
    },
  };
}

interface Apertura {
  url: string;
  opciones: OpcionesDelCanal;
  socket: SocketFalso;
}

type FabricaDePrueba = FabricaDeSocket & { aperturas: Apertura[] };

function fabricaDePrueba(): FabricaDePrueba {
  const aperturas: Apertura[] = [];
  const fabrica: FabricaDePrueba = (url: string, opciones: OpcionesDelCanal) => {
    const socket = socketFalso();
    aperturas.push({ url, opciones, socket });
    return socket;
  };
  fabrica.aperturas = aperturas;
  return fabrica;
}

function abrirCanal(
  fabrica: FabricaDePrueba,
  sesion: () => { token: string } | null,
): ReturnType<typeof crearCanalRealtime> {
  return crearCanalRealtime({ baseURL: BASE, sesion, abrir: fabrica });
}

const AVISO: AvisoSos = {
  kind: 'activated',
  alert: {
    id: '6710f2a41b2c3d4e5f607182',
    seniorId: '507f1f77bcf86cd799439011',
    status: 'ACTIVE',
    activatedAt: '2025-12-31T23:59:58.000Z',
    reportedAt: '2026-01-01T00:00:00.123Z',
  },
};

describe('canalRealtime · el handshake (S3, S9)', () => {
  it('el token sale de la sesión en el auth del handshake, cuando el manager lo pide', () => {
    const fabrica = fabricaDePrueba();
    const puerto = abrirCanal(fabrica, () => ({ token: JWT }));

    // El socket se abre al PRIMERA suscripción: nadie conecta al importar.
    puerto.suscribirAlSos(() => {});

    expect(fabrica.aperturas).toHaveLength(1);
    const apertura = fabrica.aperturas[0];
    expect(apertura?.url).toBe(BASE);
    const recibidos: Array<{ token: string }> = [];
    apertura?.opciones.auth(datos => recibidos.push(datos));
    expect(recibidos).toEqual([{ token: JWT }]);
  });

  it('sin sesión el auth manda un token vacío: el servidor lo rechaza, no el cliente', () => {
    const fabrica = fabricaDePrueba();
    const puerto = abrirCanal(fabrica, () => null);

    puerto.suscribirAlDispositivo(() => {});

    const recibidos: Array<{ token: string }> = [];
    fabrica.aperturas[0]?.opciones.auth(datos => recibidos.push(datos));
    expect(recibidos).toEqual([{ token: '' }]);
  });

  it('la sesión se lee en CADA intento: cambiar el token cambia el próximo handshake', () => {
    const fabrica = fabricaDePrueba();
    let tokenActual: string | null = JWT;
    const puerto = abrirCanal(fabrica, () => (tokenActual === null ? null : { token: tokenActual }));

    puerto.suscribirAlSos(() => {});
    const apertura = fabrica.aperturas[0];
    const recibidos: Array<{ token: string }> = [];
    apertura?.opciones.auth(datos => recibidos.push(datos));
    tokenActual = 'jwt-nuevo';
    apertura?.opciones.auth(datos => recibidos.push(datos));

    expect(recibidos).toEqual([{ token: JWT }, { token: 'jwt-nuevo' }]);
  });

  it('una segunda suscripción reusa el socket ya abierto', () => {
    const fabrica = fabricaDePrueba();
    const puerto = abrirCanal(fabrica, () => ({ token: JWT }));

    puerto.suscribirAlSos(() => {});
    puerto.suscribirAlCanal(() => {});

    expect(fabrica.aperturas).toHaveLength(1);
  });

  it('el token nunca se loguea, ni en el handshake ni en el canal (S9)', () => {
    const espias = [
      jest.spyOn(console, 'log').mockImplementation(() => {}),
      jest.spyOn(console, 'info').mockImplementation(() => {}),
      jest.spyOn(console, 'warn').mockImplementation(() => {}),
      jest.spyOn(console, 'error').mockImplementation(() => {}),
    ];
    const fabrica = fabricaDePrueba();
    const puerto = abrirCanal(fabrica, () => ({ token: JWT }));
    puerto.suscribirAlSos(() => {});
    const socket = fabrica.aperturas[0]?.socket;

    // Todo el ciclo: handshake, conexión, rechazo y entrega.
    fabrica.aperturas[0]?.opciones.auth(() => {});
    socket?.emitir('connect');
    socket?.emitir('connect_error', new Error('UNAUTHORIZED'));
    socket?.emitir(EVENTO_SOS, AVISO);

    for (const espia of espias) {
      expect(espia).not.toHaveBeenCalledWith(expect.stringContaining(JWT));
      espia.mockRestore();
    }
  });
});

describe('canalRealtime · las entregas', () => {
  function conSuscriptores(): {
    puerto: ReturnType<typeof crearCanalRealtime>;
    socket: SocketFalso;
    alSos: jest.Mock;
    alDispositivo: jest.Mock;
  } {
    const fabrica = fabricaDePrueba();
    const puerto = abrirCanal(fabrica, () => ({ token: JWT }));
    const alSos = jest.fn();
    const alDispositivo = jest.fn();
    puerto.suscribirAlSos(alSos);
    puerto.suscribirAlDispositivo(alDispositivo);
    const socket = fabrica.aperturas[0]!.socket;
    return { puerto, socket, alSos, alDispositivo };
  }

  it('sos:alert llega al suscriptor tal cual lo emitió el servidor (S6)', () => {
    const { socket, alSos } = conSuscriptores();

    socket.emitir(EVENTO_SOS, AVISO);

    expect(alSos).toHaveBeenCalledWith(AVISO);
  });

  it('device:disconnected llega a SU suscriptor: el mismo canal lo modela desde ahora (HU-028)', () => {
    const { socket, alDispositivo } = conSuscriptores();
    const aviso = { seniorId: '507f1f77bcf86cd799439011', lastSeenAt: '2026-01-01T10:00:00.000Z' };

    socket.emitir(EVENTO_DISPOSITIVO, aviso);

    expect(alDispositivo).toHaveBeenCalledWith(aviso);
  });

  it('cada secuencia entrega a SU suscriptor: el aviso del dispositivo no cruza al sos', () => {
    const { socket, alSos, alDispositivo } = conSuscriptores();

    socket.emitir(EVENTO_DISPOSITIVO, { seniorId: 'x', lastSeenAt: 'y' });

    expect(alDispositivo).toHaveBeenCalledTimes(1);
    expect(alSos).not.toHaveBeenCalled();
  });

  it('desuscribirse deja de entregar', () => {
    const fabrica = fabricaDePrueba();
    const puerto = abrirCanal(fabrica, () => ({ token: JWT }));
    const alSos = jest.fn();
    const dejar = puerto.suscribirAlSos(alSos);

    dejar();
    fabrica.aperturas[0]?.socket.emitir(EVENTO_SOS, AVISO);

    expect(alSos).not.toHaveBeenCalled();
  });
});

describe('canalRealtime · el estado del canal (S3)', () => {
  function conCanal(): { socket: SocketFalso; estados: EstadoCanal[] } {
    const fabrica = fabricaDePrueba();
    const puerto = abrirCanal(fabrica, () => ({ token: JWT }));
    const estados: EstadoCanal[] = [];
    puerto.suscribirAlSos(() => {});
    puerto.suscribirAlCanal(estado => estados.push(estado));
    const socket = fabrica.aperturas[0]!.socket;
    return { socket, estados };
  }

  it('al suscribirse entrega el estado que ya tenía el canal', () => {
    const fabrica = fabricaDePrueba();
    const puerto = abrirCanal(fabrica, () => ({ token: JWT }));
    puerto.suscribirAlSos(() => {});
    const socket = fabrica.aperturas[0]!.socket;
    socket.emitir('connect');
    const estados: EstadoCanal[] = [];

    puerto.suscribirAlCanal(estado => estados.push(estado));

    expect(estados).toEqual(['conectado']);
  });

  it('connect → conectado, disconnect → reconectando (la biblioteca reintenta sola)', () => {
    const { socket, estados } = conCanal();

    socket.emitir('connect');
    socket.emitir('disconnect');

    // La primera entrega es la del estado al suscribirse ('reconectando').
    expect(estados).toEqual(['reconectando', 'conectado', 'reconectando']);
  });

  it('el handshake rechazado con UNAUTHORIZED es sinCanal, y NUNCA lanza a la pantalla', () => {
    const { socket, estados } = conCanal();

    expect(() => socket.emitir('connect_error', new Error('UNAUTHORIZED'))).not.toThrow();
    expect(estados).toContain('sinCanal');
  });

  it('un error de red del handshake es reconectando: la sesión no fue el problema', () => {
    const { socket, estados } = conCanal();

    socket.emitir('connect_error', new Error('ECONNREFUSED'));

    // La primera es la entrega del estado al suscribirse; la segunda, el
    // error de red mapeado.
    expect(estados).toEqual(['reconectando', 'reconectando']);
  });
});
