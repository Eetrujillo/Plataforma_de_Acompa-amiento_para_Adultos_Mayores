import { crearAlmacenEnMemoria, CLAVES } from '../../../../compartido/almacen/almacen';
import type {
  AvisoDispositivo,
  AvisoSos,
  PuertoRealtime,
} from '../../../../compartido/realtime/puertoRealtime';
import type { NotificadorGuardia } from '../puertoNotificadorGuardia';
import { crearNotificadorGuardiaEnMemoria } from '../puertoNotificadorGuardia';
import { detenerTareaDeGuardia, registrarTareaDeGuardia } from '../tareaGuardia';

/**
 * La tarea del servicio en primer plano (T3 · D2): donde el proceso JS
 * vive aunque el árbol de React no exista. Lee la sesión de la bóveda para
 * el handshake (nunca la persiste), abre el canal realtime y muestra las
 * notificaciones que el dominio decide. Se suscribe UNA vez por guardia y
 * la baja queda dada al detener.
 */

const SOS_ACTIVADO: AvisoSos = {
  kind: 'activated',
  alert: {
    id: '6710f2a41b2c3d4e5f607182',
    seniorId: '507f1f77bcf86cd799439011',
    status: 'ACTIVE',
    activatedAt: '2026-03-14T13:00:00.000Z',
    reportedAt: '2026-03-14T13:00:01.123Z',
  },
};

const SOS_ATENDIDO: AvisoSos = {
  kind: 'attended',
  alert: {
    id: '6710f2a41b2c3d4e5f607182',
    seniorId: '507f1f77bcf86cd799439011',
    status: 'ATTENDED',
    activatedAt: '2026-03-14T13:00:00.000Z',
    reportedAt: '2026-03-14T13:00:01.123Z',
    attendedBy: '507f1f77bcf86cd7994390aa',
    attendedAt: '2026-03-14T13:02:10.456Z',
  },
};

const DESCONEXION: AvisoDispositivo = {
  seniorId: '507f1f77bcf86cd799439011',
  lastSeenAt: '2026-03-14T12:30:00.000Z',
};

/** El canal de mentira: guarda las suscripciones para emitir después. */
function canalDeMentira(): {
  puerto: PuertoRealtime;
  emitirSos(aviso: AvisoSos): void;
  emitirDispositivo(aviso: AvisoDispositivo): void;
  suscritos(): { sos: number; dispositivo: number };
} {
  let alSos: ((aviso: AvisoSos) => void) | null = null;
  let alDispositivo: ((aviso: AvisoDispositivo) => void) | null = null;
  return {
    puerto: {
      suscribirAlSos(alRecibir) {
        alSos = alRecibir;
        return () => {
          alSos = null;
        };
      },
      suscribirAlDispositivo(alRecibir) {
        alDispositivo = alRecibir;
        return () => {
          alDispositivo = null;
        };
      },
      suscribirAlCanal() {
        return () => {};
      },
    },
    emitirSos(aviso) {
      alSos?.(aviso);
    },
    emitirDispositivo(aviso) {
      alDispositivo?.(aviso);
    },
    suscritos: () => ({ sos: alSos === null ? 0 : 1, dispositivo: alDispositivo === null ? 0 : 1 }),
  };
}

interface Deps {
  canal: ReturnType<typeof canalDeMentira>;
  notificador: ReturnType<typeof crearNotificadorGuardiaEnMemoria>;
  almacen: ReturnType<typeof crearAlmacenEnMemoria>;
  sesionLeida: { veces: number };
}

function dependencias(activa: boolean): Deps {
  const almacen = crearAlmacenEnMemoria({ [CLAVES.guardiaActiva]: activa ? 'true' : 'false' });
  return {
    canal: canalDeMentira(),
    notificador: crearNotificadorGuardiaEnMemoria(),
    almacen,
    sesionLeida: { veces: 0 },
  };
}

function puertos(deps: Deps): Parameters<typeof registrarTareaDeGuardia>[0] {
  return {
    realtime: deps.canal.puerto,
    almacen: deps.almacen,
    notificador: deps.notificador,
    // La sesión se LEÉ del búnker en cada arranque: nunca se persiste.
    asegurarSesion: () => {
      deps.sesionLeida.veces += 1;
      return Promise.resolve(null);
    },
  };
}

async function asentar(): Promise<void> {
  await new Promise(resuelto => setTimeout(() => resuelto(undefined), 0));
}

afterEach(() => {
  // El singleton de la tarea vive entre suites: siempre se baja.
  detenerTareaDeGuardia();
});

describe('tareaGuardia · con la guardia activa', () => {
  it('la tarea arranca, lee la sesión, se suscribe al canal y mantiene la promesa viva', async () => {
    const deps = dependencias(true);
    registrarTareaDeGuardia(puertos(deps));

    const enMarcha = deps.notificador.arrancarLaTarea();
    await asentar();

    expect(deps.sesionLeida.veces).toBe(1);
    expect(deps.canal.suscritos()).toEqual({ sos: 1, dispositivo: 1 });
    // La promesa NO se resuelve: es la que mantiene vivo el servicio.
    let resuelta = false;
    enMarcha.then(() => {
      resuelta = true;
    });
    await asentar();
    expect(resuelta).toBe(false);

    await detenerTareaDeGuardia();
    await expect(enMarcha).resolves.toBeUndefined();
    expect(deps.canal.suscritos()).toEqual({ sos: 0, dispositivo: 0 });
  });

  it('un `activated` se notifica con el texto del dominio; un `attended` no', async () => {
    const deps = dependencias(true);
    registrarTareaDeGuardia(puertos(deps));
    const enMarcha = deps.notificador.arrancarLaTarea();
    await asentar();

    deps.canal.emitirSos(SOS_ACTIVADO);
    deps.canal.emitirSos(SOS_ATENDIDO);
    await asentar();

    expect(deps.notificador.alertas().map(a => a.titulo)).toEqual(['Emergencia SOS']);
    expect(deps.notificador.alertas()[0]?.cuerpo).toBe(
      'Tu adulto mayor activó el botón de emergencia. Ábrela para ver la ubicación y atenderla.',
    );

    await detenerTareaDeGuardia();
    await enMarcha;
  });

  it('una desconexión del teléfono se notifica', async () => {
    const deps = dependencias(true);
    registrarTareaDeGuardia(puertos(deps));
    const enMarcha = deps.notificador.arrancarLaTarea();
    await asentar();

    deps.canal.emitirDispositivo(DESCONEXION);
    await asentar();

    expect(deps.notificador.alertas().map(a => a.titulo)).toEqual(['Teléfono sin reportar']);

    await detenerTareaDeGuardia();
    await enMarcha;
  });

  it('al arrancar de nuevo el servicio (otra notificación fija) NO se duplica la suscripción', async () => {
    const deps = dependencias(true);
    registrarTareaDeGuardia(puertos(deps));

    const primera = deps.notificador.arrancarLaTarea();
    await asentar();
    const segunda = deps.notificador.arrancarLaTarea();
    await asentar();

    expect(deps.canal.suscritos()).toEqual({ sos: 1, dispositivo: 1 });
    expect(deps.sesionLeida.veces).toBe(1);

    await detenerTareaDeGuardia();
    await primera;
    await segunda;
  });

  it('un error al leer la sesión no revienta la tarea: queda suscripto igual', async () => {
    const deps = dependencias(true);
    const conFallo = {
      ...puertos(deps),
      asegurarSesion: () => Promise.reject(new Error('bóveda caída')),
    };
    registrarTareaDeGuardia(conFallo);

    const enMarcha = deps.notificador.arrancarLaTarea();
    await asentar();

    expect(deps.canal.suscritos()).toEqual({ sos: 1, dispositivo: 1 });
    let resuelta = false;
    enMarcha.then(() => {
      resuelta = true;
    });
    await asentar();
    expect(resuelta).toBe(false);

    await detenerTareaDeGuardia();
    await expect(enMarcha).resolves.toBeUndefined();
  });
});

describe('tareaGuardia · con la guardia apagada', () => {
  it('la tarea resuelve en el acto y no se suscribe a nada', async () => {
    const deps = dependencias(false);
    registrarTareaDeGuardia(puertos(deps));

    const enMarcha = deps.notificador.arrancarLaTarea();

    await expect(enMarcha).resolves.toBeUndefined();
    expect(deps.canal.suscritos()).toEqual({ sos: 0, dispositivo: 0 });
    expect(deps.sesionLeida.veces).toBe(0);
  });
});

describe('tareaGuardia · sin registrarse', () => {
  it('detener sin tarea registrada no explota', async () => {
    await expect(detenerTareaDeGuardia()).resolves.toBeUndefined();
  });
});

describe('tareaGuardia · tipos', () => {
  it('el notificador cumple el puerto', () => {
    const doble: NotificadorGuardia = crearNotificadorGuardiaEnMemoria();
    expect(typeof doble.iniciarGuardia).toBe('function');
  });
});
