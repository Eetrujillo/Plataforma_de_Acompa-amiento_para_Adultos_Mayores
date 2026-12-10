import { act, render, screen, fireEvent, waitFor } from '@testing-library/react-native';
import { clienteMemoria } from '../../auth/__tests__/soporte';
import type { UsuarioFamiliar } from '../../../compartido/sesion/sesionFamiliar';
import type { Actividad } from '../../actividades/datos/puertoActividades';
import { crearPerfiles } from '../../perfiles/datos/perfilesApi';
import { crearRed } from '../../perfiles/datos/redApi';
import { crearActividades } from '../../actividades/datos/actividadesApi';
import { crearBitacora } from '../../../compartido/bitacora/bitacoraApi';
import type { PerfilSenior, PuertoPerfiles } from '../../perfiles/datos/puertoPerfiles';
import type { AvisoDispositivo, PuertoRealtime } from '../../../compartido/realtime/puertoRealtime';
import type { EstadoCanal } from '../../../compartido/realtime/puertoRealtime';
import { crearSos } from '../../sos/datos/sosApi';
import { crearUbicacion } from '../../ubicacion/datos/ubicacionApi';
import { FlujoPanelFamiliar, type PropsFlujoPanelFamiliar } from '../FlujoPanelFamiliar';

/**
 * El flujo del panel (T4): panel ⇄ alta ⇄ red de cuidadores (P8). El perfil
 * nuevo vuelve al panel por el SERVIDOR (S5: recarga del servidor, no se
 * agrega a mano) y un 401 de cualquiera de las tres cierra la sesión y va al
 * login en vez de mostrar una lista vacía que mienta (S12).
 */

const ROSA: PerfilSenior = {
  id: '507f1f77bcf86cd799439011',
  fullName: 'Rosa Pérez',
  timezone: 'America/Bogota',
  linkStatus: 'PENDING',
  createdAt: '2026-11-05T20:41:00.000Z',
};

let memoria: ReturnType<typeof clienteMemoria>;
let alSesionVencida: jest.Mock;
let puertos: PuertoPerfiles;
let red: ReturnType<typeof crearRed>;
let gustosActividades: ReturnType<typeof crearActividades>;
let gustosBitacora: ReturnType<typeof crearBitacora>;
let gustosSos: ReturnType<typeof crearSos>;
let gustosUbicacion: ReturnType<typeof crearUbicacion>;
let canal: ReturnType<typeof canalDePrueba>;
/**
 * P24 · T1: el panel del flujo SÍ se suscribe al dispositivo — el gancho del
 * aviso vive dentro de `PanelQueLista`. El doble entrega lo que el test
 * emite y deja mudos los canales que la ronda no usa.
 */
function canalDePrueba(): {
  puerto: PuertoRealtime;
  emitirDispositivo(aviso: AvisoDispositivo): void;
  cambiarCanal(estado: EstadoCanal): void;
} {
  let alDispositivo: ((aviso: AvisoDispositivo) => void) | null = null;
  let alCanal: ((estado: EstadoCanal) => void) | null = null;
  return {
    puerto: {
      suscribirAlSos: () => () => {},
      suscribirAlDispositivo(alRecibir) {
        alDispositivo = alRecibir;
        return () => {
          alDispositivo = null;
        };
      },
      suscribirAlCanal(alCambiar) {
        alCanal = alCambiar;
        return () => {
          alCanal = null;
        };
      },
    },
    emitirDispositivo(aviso) {
      alDispositivo?.(aviso);
    },
    cambiarCanal(estado) {
      alCanal?.(estado);
    },
  };
}

beforeEach(() => {
  memoria = clienteMemoria();
  memoria.usarSesion({ token: 'jwt-cuidador' });
  alSesionVencida = jest.fn();
  puertos = crearPerfiles(memoria.cliente);
  red = crearRed(memoria.cliente);
  gustosActividades = crearActividades(memoria.cliente);
  gustosBitacora = crearBitacora(memoria.cliente);
  gustosSos = crearSos(memoria.cliente);
  gustosUbicacion = crearUbicacion(memoria.cliente);
  canal = canalDePrueba();
});

function props(): PropsFlujoPanelFamiliar {
  return {
    perfiles: puertos,
    red,
    actividades: gustosActividades,
    bitacora: gustosBitacora,
    sos: gustosSos,
    ubicacion: gustosUbicacion,
    realtime: canal.puerto,
    alSesionVencida,
  };
}

function listarPedidos(): number {
  return memoria.pedidos.filter(pedido => pedido.metodo === 'GET' && pedido.url === '/api/seniors').length;
}

function crearPedidos(): number {
  return memoria.pedidos.filter(pedido => pedido.metodo === 'POST' && pedido.url === '/api/seniors').length;
}

describe('panel ⇄ alta (T4, S5)', () => {
  // C11 (tramo B): la espera ya es POR CONDICIÓN (`waitFor` sobre el texto
  // del servidor), pero le tope del test cuenta la CARGA del módulo
  // entero del panel, que en la suite completa compite con los demás workers:
  // puede exceder el tope por defecto de 5 s (solo tarda ~300 ms). Se sube
  // el tope por el reloj de carga, no por la lógica del flujo.
  it('el panel carga contra el servidor al abrir', async () => {
    memoria.responder('GET /api/seniors', 200, { seniors: [ROSA] });

    render(<FlujoPanelFamiliar {...props()} />);

    await waitFor(() => expect(screen.getByText('Rosa Pérez')).toBeTruthy());
    expect(listarPedidos()).toBe(1);
  }, 15_000);

  it('Crear perfil lleva al alta del adulto mayor', async () => {
    memoria.responder('GET /api/seniors', 200, { seniors: [] });

    render(<FlujoPanelFamiliar {...props()} />);

    await waitFor(() => expect(screen.getByRole('button', { name: 'Crear perfil' })).toBeTruthy());
    fireEvent.press(screen.getByRole('button', { name: 'Crear perfil' }));
    expect(screen.getByRole('header', { name: 'Nuevo adulto mayor' })).toBeTruthy();
  }, 15_000);

  it('la tarjeta abre la red de cuidadores (P8), que carga contra el servidor', async () => {
    memoria.responder('GET /api/seniors', 200, { seniors: [ROSA] });
    memoria.usarSesion({ token: 'jwt-cuidador' });
    memoria.responder(`GET /api/seniors/${ROSA.id}/caregivers`, 200, {
      caregivers: [
        {
          id: '507f1f77bcf86cd799439012',
          fullName: 'Ana María',
          role: 'OWNER',
          linkedAt: '2026-10-01T10:00:00.000Z',
        },
      ],
    });
    memoria.responder(`GET /api/seniors/${ROSA.id}/invitations`, 200, { invitations: [] });

    render(<FlujoPanelFamiliar {...props()} />);

    await waitFor(() => expect(screen.getByRole('button', { name: 'Red de cuidadores de Rosa Pérez' })).toBeTruthy());
    fireEvent.press(screen.getByRole('button', { name: 'Red de cuidadores de Rosa Pérez' }));

    expect(screen.getByRole('header', { name: 'Red de cuidadores' })).toBeTruthy();
    expect(await screen.findByText('Ana María')).toBeTruthy();
    expect(screen.getByText('Cuidador principal')).toBeTruthy();
  }, 15_000);

  it('un 401 de la red de cuidadores cierra la sesión por medio del navegador — S12', async () => {
    memoria.responder('GET /api/seniors', 200, { seniors: [ROSA] });
    memoria.usarSesion({ token: 'jwt-que-dejaba-de-valer' });
    memoria.responder(`GET /api/seniors/${ROSA.id}/caregivers`, 401, {
      error: { code: 'UNAUTHORIZED', message: 'La sesión no es válida' },
    });
    memoria.responder(`GET /api/seniors/${ROSA.id}/invitations`, 401, {
      error: { code: 'UNAUTHORIZED', message: 'La sesión no es válida' },
    });

    render(<FlujoPanelFamiliar {...props()} />);

    await waitFor(() => expect(screen.getByRole('button', { name: 'Red de cuidadores de Rosa Pérez' })).toBeTruthy());
    fireEvent.press(screen.getByRole('button', { name: 'Red de cuidadores de Rosa Pérez' }));

    await waitFor(() => expect(alSesionVencida).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole('header', { name: 'Red de cuidadores' })).toBeNull();
  }, 15_000);

  it('el éxito del alta VUELVE al panel y lo RECARGA del servidor — S5, sin agregar a mano', async () => {
    memoria.usarSesion({ token: 'jwt-cuidador' });
    memoria.responder('GET /api/seniors', 200, { seniors: [] });
    memoria.responder('POST /api/seniors', 201, ROSA);
    // La recarga del regreso pregunta al servidor; su respuesta es la verdad.
    memoria.responder('GET /api/seniors', 200, { seniors: [ROSA] });

    render(<FlujoPanelFamiliar {...props()} />);

    await waitFor(() => expect(screen.getByRole('button', { name: 'Crear perfil' })).toBeTruthy());
    fireEvent.press(screen.getByRole('button', { name: 'Crear perfil' }));
    expect(screen.getByRole('header', { name: 'Nuevo adulto mayor' })).toBeTruthy();

    fireEvent.changeText(screen.getByLabelText('Nombre completo'), 'Rosa Pérez');
    fireEvent.changeText(screen.getByLabelText('Nombre del contacto'), 'Ana Pérez');
    fireEvent.changeText(screen.getByLabelText('Teléfono'), '+573001234567');
    fireEvent.press(screen.getByRole('button', { name: 'Crear perfil' }));

    await waitFor(() => expect(screen.getByText('Rosa Pérez')).toBeTruthy());
    expect(listarPedidos()).toBe(2);
    expect(crearPedidos()).toBe(1);
    // S5: la lista es la del servidor, sin un registro agregado a mano.
    expect(screen.getAllByText('Rosa Pérez')).toHaveLength(1);
  });

  it('un 401 del panel cierra la sesión por medio del navegador — S12, lista vacía que miente NO se muestra', async () => {
    memoria.usarSesion({ token: 'jwt-que-dejaba-de-valer' });
    memoria.responder('GET /api/seniors', 401, {
      error: { code: 'UNAUTHORIZED', message: 'La sesión no es válida' },
    });

    const { toJSON } = render(<FlujoPanelFamiliar {...props()} />);

    // Nada que parezca «no tenés adultos mayores»: el flujo se apaga.
    await waitFor(() => expect(toJSON()).toBeNull());
    expect(alSesionVencida).toHaveBeenCalledTimes(1);
    expect(listarPedidos()).toBe(1);
    expect(screen.queryByText('Todavía no acompañás a nadie.')).toBeNull();
  });
});

describe('panel ⇄ desvinculación del dispositivo (P9 · HU-012)', () => {
  const ROSA_LINKED: PerfilSenior = { ...ROSA, linkStatus: 'LINKED' };

  beforeAll(() => {
    jest.spyOn(console, 'log').mockImplementation(() => undefined);
    jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
  });
  afterAll(() => {
    jest.restoreAllMocks();
  });

  beforeEach(() => {
    memoria.usarSesion({ token: 'jwt-cuidador' });
    memoria.responder(`GET /api/seniors/${ROSA.id}`, 200, ROSA);
    memoria.responder(`GET /api/seniors/${ROSA.id}/caregivers`, 200, {
      caregivers: [
        {
          id: '507f1f77bcf86cd799439012',
          fullName: 'Juan Gómez',
          role: 'OWNER',
          linkedAt: '2026-10-01T10:00:00.000Z',
        },
      ],
    });
    memoria.responder(`GET /api/seniors/${ROSA.id}/invitations`, 200, { invitations: [] });
  });

  it('la tarjeta de un perfil ya LINKED abre el P9, que carga contra el servidor', async () => {
    memoria.responder(`GET /api/seniors/${ROSA_LINKED.id}/caregivers`, 200, {
      caregivers: [
        {
          id: '507f1f77bcf86cd799439012',
          fullName: 'Juan Gómez',
          role: 'OWNER',
          linkedAt: '2026-10-01T10:00:00.000Z',
        },
      ],
    });
    memoria.responder(`GET /api/seniors/${ROSA_LINKED.id}/invitations`, 200, { invitations: [] });
    memoria.responder('GET /api/seniors', 200, { seniors: [ROSA_LINKED] });

    render(<FlujoPanelFamiliar {...props()} />);

    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: 'Desvincular el dispositivo de Rosa Pérez' }),
      ).toBeTruthy(),
    );
    fireEvent.press(
      screen.getByRole('button', { name: 'Desvincular el dispositivo de Rosa Pérez' }),
    );

    expect(screen.getByRole('header', { name: 'Desvincular el dispositivo' })).toBeTruthy();
    expect(await screen.findByText('Rosa Pérez')).toBeTruthy();
    expect(screen.getByText('Cuidador principal')).toBeTruthy();
  }, 15_000);

  it('confirmada la desvinculación, el flujo VUELVE al panel y el estado mostrado es PENDIENTE-DE-VINCULAR — RF-9.2/T2 (servidor)', async () => {
    memoria.responder(`GET /api/seniors/${ROSA_LINKED.id}/caregivers`, 200, {
      caregivers: [
        {
          id: '507f1f77bcf86cd799439012',
          fullName: 'Juan Gómez',
          role: 'OWNER',
          linkedAt: '2026-10-01T10:00:00.000Z',
        },
      ],
    });
    memoria.responder(`GET /api/seniors/${ROSA_LINKED.id}/invitations`, 200, { invitations: [] });
    memoria.responder('GET /api/seniors', 200, { seniors: [ROSA_LINKED] });

    render(<FlujoPanelFamiliar {...props()} />);

    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: 'Desvincular el dispositivo de Rosa Pérez' }),
      ).toBeTruthy(),
    );
    fireEvent.press(
      screen.getByRole('button', { name: 'Desvincular el dispositivo de Rosa Pérez' }),
    );

    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Desvincular el dispositivo' })).toBeTruthy(),
    );
    fireEvent.press(screen.getByRole('button', { name: 'Desvincular el dispositivo' }));

    memoria.responder(`DELETE /api/seniors/${ROSA_LINKED.id}/device`, 204, undefined);
    memoria.responder(
      `GET /api/seniors/${ROSA_LINKED.id}`,
      200,
      { ...ROSA_LINKED, linkStatus: 'PENDING' },
    );
    // La lista recargada del panel, tras el regreso, dice el estado nuevo.
    memoria.responder('GET /api/seniors', 200, {
      seniors: [{ ...ROSA_LINKED, linkStatus: 'PENDING' }],
    });
    fireEvent.press(screen.getByRole('button', { name: 'Sí, desvincular el dispositivo' }));

    // P9b · RF-9.2: el flujo regresa; el panel REMONTA, la lista vuelve a
    // pedirle la verdad al servidor y el estado mostrado es pendiente.
    await waitFor(() => expect(screen.getByText('Pendiente de vincular')).toBeTruthy());
    expect(listarPedidos()).toBe(2);
  }, 15_000);

  it('la tarjeta de un perfil PENDING NO ofrece desvincular: no hay teléfono que quitar', async () => {
    memoria.responder('GET /api/seniors', 200, {
      seniors: [{ ...ROSA, linkStatus: 'PENDING' }],
    });

    render(<FlujoPanelFamiliar {...props()} />);

    await waitFor(() => expect(screen.getByText('Rosa Pérez')).toBeTruthy());
    expect(
      screen.queryByRole('button', { name: 'Desvincular el dispositivo de Rosa Pérez' }),
    ).toBeNull();
  }, 15_000);
});

describe('panel ⇄ rutina (P18 · HU-016/HU-018)', () => {
  it('la tarjeta abre la rutina del día, que pide SIN ?date y muestra SU día', async () => {
    memoria.responder('GET /api/seniors', 200, { seniors: [ROSA] });
    memoria.responder(`GET /api/seniors/${ROSA.id}/activities`, 200, {
      date: '2026-03-14',
      activities: [],
    });

    render(<FlujoPanelFamiliar {...props()} />);

    await waitFor(() => expect(screen.getByRole('button', { name: `Ver la rutina de ${ROSA.fullName}` })).toBeTruthy());
    fireEvent.press(screen.getByRole('button', { name: `Ver la rutina de ${ROSA.fullName}` }));

    expect(await screen.findByText('La rutina del día 2026-03-14')).toBeTruthy();
    expect(
      memoria.pedidos.some(
        pedido =>
          pedido.metodo === 'GET' &&
          pedido.url === `/api/seniors/${ROSA.id}/activities` &&
          !/date=/.test(pedido.url),
      ),
    ).toBe(true);
  }, 15_000);

  it('Nueva actividad abre el formulario de crear; el éxito vuelve al listado y RECARGA del servidor', async () => {
    memoria.responder('GET /api/seniors', 200, { seniors: [ROSA] });
    memoria.responder(`GET /api/seniors/${ROSA.id}/activities`, 200, {
      date: '2026-03-14',
      activities: [],
    });

    render(<FlujoPanelFamiliar {...props()} />);

    fireEvent.press(await screen.findByLabelText(`Ver la rutina de ${ROSA.fullName}`));
    fireEvent.press(await screen.findByText('Nueva actividad'));
    expect(screen.getByRole('header', { name: 'Nueva actividad' })).toBeTruthy();

    memoria.responder(`POST /api/seniors/${ROSA.id}/activities`, 201, {
      activity: {
        id: '6710f2a41b2c3d4e5f607182',
        seniorId: ROSA.id,
        title: 'Remedios de la mañana',
        scheduledAt: '2026-03-15T13:00:00.000Z',
        timezone: ROSA.timezone,
        status: 'PENDING_APPROVAL',
        createdBy: '507f1f77bcf86cd799439012',
        createdAt: '2026-03-14T10:00:00.000Z',
        updatedAt: '2026-03-14T10:00:00.000Z',
      },
      warnings: [],
    });

    fireEvent.changeText(screen.getByLabelText('Título de la actividad para Rosa Pérez'), 'Remedios de la mañana');
    fireEvent.changeText(screen.getByLabelText('Fecha de la primera actividad'), '2026-03-15');
    fireEvent.changeText(screen.getByLabelText('Hora de la actividad'), '08:00');
    fireEvent.press(screen.getByLabelText('Crear actividad'));

    // El éxito remonta la RUTINA (no se agrega nada a mano): el listado
    // vuelve a preguntar al servidor.
    await waitFor(() =>
      expect(
        memoria.pedidos.filter(
          pedido => pedido.metodo === 'GET' && pedido.url === `/api/seniors/${ROSA.id}/activities`,
        ).length,
      ).toBeGreaterThanOrEqual(2),
    );
  }, 15_000);

  it('un 401 de la rutina cierra la sesión por medio del navegador — S12', async () => {
    memoria.responder('GET /api/seniors', 200, { seniors: [ROSA] });
    memoria.usarSesion({ token: 'jwt-que-dejaba-de-valer' });
    memoria.responder(`GET /api/seniors/${ROSA.id}/activities`, 401, {
      error: { code: 'UNAUTHORIZED', message: 'La sesión no es válida' },
    });

    render(<FlujoPanelFamiliar {...props()} />);

    fireEvent.press(await screen.findByLabelText(`Ver la rutina de ${ROSA.fullName}`));

    await waitFor(() => expect(alSesionVencida).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole('header', { name: `Rutina de ${ROSA.fullName}` })).toBeNull();
  }, 15_000);
});

describe('panel ⇄ rutina: quién decide (P19 · HU-017, S2)', () => {
  const POR_APROBAR: Actividad = {
    id: '6710f2a41b2c3d4e5f607182',
    seniorId: ROSA.id,
    title: 'Remedios de la mañana',
    scheduledAt: '2026-03-14T13:00:00.000Z',
    timezone: ROSA.timezone,
    status: 'PENDING_APPROVAL',
    createdBy: '507f1f77bcf86cd799439012',
    createdAt: '2026-03-14T10:00:00.000Z',
    updatedAt: '2026-03-14T10:00:00.000Z',
  };
  const JUAN: UsuarioFamiliar = {
    id: '507f1f77bcf86cd799439012',
    email: 'juan@example.com',
    fullName: 'Juan Gómez',
  };

  beforeEach(() => {
    memoria.responder('GET /api/seniors', 200, { seniors: [ROSA] });
    memoria.responder(`GET /api/seniors/${ROSA.id}/activities`, 200, {
      date: '2026-03-14',
      activities: [POR_APROBAR],
    });
    // La etiqueta la dice el servidor: la red del perfil con SU role.
    memoria.responder(`GET /api/seniors/${ROSA.id}/caregivers`, 200, {
      caregivers: [
        {
          id: JUAN.id,
          fullName: JUAN.fullName,
          role: 'OWNER',
          linkedAt: '2026-10-01T10:00:00.000Z',
        },
      ],
    });
  });

  it('la sesión del OWNER de la red ve Aprobar y Rechazar en la rutina (S2)', async () => {
    render(<FlujoPanelFamiliar {...props()} usuario={JUAN} />);

    fireEvent.press(await screen.findByLabelText(`Ver la rutina de ${ROSA.fullName}`));

    expect(await screen.findByLabelText(`Aprobar ${POR_APROBAR.title}`)).toBeTruthy();
    expect(screen.getByLabelText(`Rechazar ${POR_APROBAR.title}`)).toBeTruthy();
  }, 15_000);

  it('un vinculado que NO es el OWNER no los ve: no se dibuja lo que el 403 va a rechazar (S2)', async () => {
    memoria.responder(`GET /api/seniors/${ROSA.id}/caregivers`, 200, {
      caregivers: [
        {
          id: JUAN.id,
          fullName: JUAN.fullName,
          role: 'FAMILY',
          linkedAt: '2026-10-01T10:00:00.000Z',
        },
      ],
    });

    render(<FlujoPanelFamiliar {...props()} usuario={JUAN} />);

    fireEvent.press(await screen.findByLabelText(`Ver la rutina de ${ROSA.fullName}`));
    await screen.findByText('La rutina del día 2026-03-14');
    expect(screen.queryByLabelText(`Aprobar ${POR_APROBAR.title}`)).toBeNull();
    expect(screen.queryByLabelText(`Rechazar ${POR_APROBAR.title}`)).toBeNull();
  }, 15_000);

  it('sin la sesión no se dibuja NINGÚN control de decisión (S2, conservador)', async () => {
    render(<FlujoPanelFamiliar {...props()} />);

    fireEvent.press(await screen.findByLabelText(`Ver la rutina de ${ROSA.fullName}`));
    await screen.findByText('La rutina del día 2026-03-14');
    expect(screen.queryByLabelText(`Aprobar ${POR_APROBAR.title}`)).toBeNull();
  }, 15_000);
});

/**
 * P24 · T1: el aviso de desconexión vive en el panel del flujo. El gancho
 * se suscribe por el puerto realtime REAL de la composición — acá el doble
 * emite lo que el servidor diría — y la banda sale SOBRE la lista sin
 * ensuciarla (S3); un canal caído no es un error del panel (S4).
 */
describe('el aviso de desconexión en el panel (P24 · HU-028)', () => {
  it('el evento dibuja la banda con el nombre del perfil y la lista sigue ahí', async () => {
    memoria.responder('GET /api/seniors', 200, { seniors: [ROSA] });

    render(<FlujoPanelFamiliar {...props()} />);
    await waitFor(() => expect(screen.getByText('Rosa Pérez')).toBeTruthy());

    act(() => {
      canal.emitirDispositivo({ seniorId: ROSA.id, lastSeenAt: '2026-03-14T13:00:00.000Z' });
    });

    expect(screen.getByText('Aviso de Rosa Pérez')).toBeTruthy();
    expect(screen.getByText('Rosa Pérez')).toBeTruthy();
  }, 15_000);

  it('descartarla la quita y un evento NUEVO del mismo perfil la vuelve a mostrar (S3)', async () => {
    memoria.responder('GET /api/seniors', 200, { seniors: [ROSA] });

    render(<FlujoPanelFamiliar {...props()} />);
    await waitFor(() => expect(screen.getByText('Rosa Pérez')).toBeTruthy());
    act(() => {
      canal.emitirDispositivo({ seniorId: ROSA.id, lastSeenAt: '2026-03-14T13:00:00.000Z' });
    });
    expect(screen.getByText('Aviso de Rosa Pérez')).toBeTruthy();

    fireEvent.press(screen.getByRole('button', { name: 'Descartar el aviso de Rosa Pérez' }));
    expect(screen.queryByText('Aviso de Rosa Pérez')).toBeNull();

    act(() => {
      canal.emitirDispositivo({ seniorId: ROSA.id, lastSeenAt: '2026-03-14T16:00:00.000Z' });
    });
    expect(screen.getByText('Aviso de Rosa Pérez')).toBeTruthy();
  }, 15_000);

  it('un perfil que la lista no conoce no tumba el panel ni inventa un nombre', async () => {
    memoria.responder('GET /api/seniors', 200, { seniors: [ROSA] });

    render(<FlujoPanelFamiliar {...props()} />);
    await waitFor(() => expect(screen.getByText('Rosa Pérez')).toBeTruthy());

    act(() => {
      canal.emitirDispositivo({
        seniorId: '999f1f77bcf86cd799439099',
        lastSeenAt: '2026-03-14T13:00:00.000Z',
      });
    });

    expect(screen.getByText('Aviso de un adulto mayor')).toBeTruthy();
    // RG-1: el id del evento jamás aparece en pantalla.
    expect(screen.queryByText('999f1f77bcf86cd799439099')).toBeNull();
    expect(screen.getByText('Rosa Pérez')).toBeTruthy();
  }, 15_000);

  it('canal caído: la lista sigue, no hay banda ni estado de error (S4)', async () => {
    memoria.responder('GET /api/seniors', 200, { seniors: [ROSA] });

    render(<FlujoPanelFamiliar {...props()} />);
    await waitFor(() => expect(screen.getByText('Rosa Pérez')).toBeTruthy());

    act(() => {
      canal.cambiarCanal('sinCanal');
    });

    expect(
      screen.getByText('Sin conexión en tiempo real. La pantalla sigue consultando al servidor.'),
    ).toBeTruthy();
    expect(screen.queryByText(/Aviso de/)).toBeNull();
    expect(screen.queryByText('Volver a intentar')).toBeNull();
    expect(screen.getByText('Rosa Pérez')).toBeTruthy();
  }, 15_000);
});


/**
 * P23 · HU-027: la tarjeta del panel abre la ubicación del día, que lee la
 * ruta SIN `?date` (el hoy del PERFIL lo resuelve el servidor) y muestra el
 * día DEVUELTO. El regreso vuelve al panel sin perder la lista (S6).
 */
describe('panel ⇄ ubicación (P23 · HU-027)', () => {
  it('la tarjeta abre la ubicación, que pide SIN ?date y muestra el día del sobre', async () => {
    memoria.responder('GET /api/seniors', 200, { seniors: [ROSA] });
    memoria.responder(`GET /api/seniors/${ROSA.id}/location`, 200, {
      date: '2026-03-14',
      points: [
        {
          id: '6710f2a41b2c3d4e5f607182',
          seniorId: ROSA.id,
          lat: 4.711,
          lng: -74.0721,
          capturedAt: '2026-03-14T15:00:00.000Z',
          recordedAt: '2026-03-14T15:00:07.456Z',
        },
      ],
    });

    render(<FlujoPanelFamiliar {...props()} />);

    await waitFor(() => expect(screen.getByRole('button', { name: `Ubicación de ${ROSA.fullName}` })).toBeTruthy());
    fireEvent.press(screen.getByRole('button', { name: `Ubicación de ${ROSA.fullName}` }));

    expect(await screen.findByText('Ubicación de Rosa Pérez')).toBeTruthy();
    expect(await screen.findByText('2026-03-14')).toBeTruthy();
    expect(
      memoria.pedidos.some(
        pedido =>
          pedido.metodo === 'GET' &&
          pedido.url === `/api/seniors/${ROSA.id}/location` &&
          !/date=/.test(pedido.url),
      ),
    ).toBe(true);
    // El regreso vuelve al panel: la lista del servidor sigue ahí (S6).
    fireEvent.press(screen.getByLabelText('Volver'));
    expect(await screen.findByText('Rosa Pérez')).toBeTruthy();
  }, 15_000);

  it('un 401 de la ubicación cierra la sesión por medio del navegador — S12', async () => {
    memoria.responder('GET /api/seniors', 200, { seniors: [ROSA] });
    memoria.usarSesion({ token: 'jwt-que-dejaba-de-valer' });
    memoria.responder(`GET /api/seniors/${ROSA.id}/location`, 401, {
      error: { code: 'UNAUTHORIZED', message: 'La sesión no es válida' },
    });

    render(<FlujoPanelFamiliar {...props()} />);

    fireEvent.press(await screen.findByLabelText(`Ubicación de ${ROSA.fullName}`));

    await waitFor(() => expect(alSesionVencida).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole('header', { name: `Ubicación de ${ROSA.fullName}` })).toBeNull();
  }, 15_000);
});
