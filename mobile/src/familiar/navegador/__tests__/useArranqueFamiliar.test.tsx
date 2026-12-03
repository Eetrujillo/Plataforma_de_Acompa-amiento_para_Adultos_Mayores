import { renderHook, act, waitFor } from '@testing-library/react-native';
import {
  crearAlmacenSecretosEnMemoria,
  type AlmacenSecretos,
} from '../../../compartido/sesion/puertoSecretos';
import {
  crearAlmacenEnMemoria,
  type Almacen,
} from '../../../compartido/almacen/almacen';
import {
  fijarSesionFamiliar,
  servirSesionFamiliar,
  quitarSesionFamiliar,
  type SesionFamiliar,
} from '../../../compartido/sesion/sesionFamiliar';
import { clienteMemoria, relojYprogramador } from '../../auth/__tests__/soporte';
import { MENSAJE_FALLO_GUARDANDO } from '../../auth/ui/useLoginFamiliar';
import { crearAutenticacion } from '../../auth/datos/autenticacionApi';
import type { PuertosArranqueFamiliar } from '../useArranqueFamiliar';
import { useArranqueFamiliar } from '../useArranqueFamiliar';

/**
 * T6 (S2, S5, S12, S13): el arranque decide login o panel con la bóveda
 * leída de forma asíncrona; un 401 de `sv` inválido limpia y vuelve al
 * login sin bucle; el succès del login guarda el token en la bóveda del
 * cuidador (S1); el 201 del registro navega a la pendiente.
 */

const SESION: SesionFamiliar = {
  token: 'jwt-del-cuidador',
  usuario: { id: 'u1', email: 'ana@x.com', fullName: 'Ana María' },
};

let memoria: ReturnType<typeof clienteMemoria>;

beforeEach(() => {
  memoria = clienteMemoria();
});

function bodega(): { almacen: Almacen; secretos: AlmacenSecretos } {
  return { almacen: crearAlmacenEnMemoria(), secretos: crearAlmacenSecretosEnMemoria() };
}

interface Nudo {
  opciones: PuertosArranqueFamiliar;
  avanzar: (ms: number) => void;
  bodega: ReturnType<typeof bodega>;
  contarMe: () => number;
}

function nudo(conSesion = false): Nudo {
  const bode = bodega();
  const minutos = relojYprogramador();
  // La sesión que el arranque hallará en la bóveda del cuidador.
  const leerSesion = caciones(conSesion, bode);
  return {
    opciones: {
      leerSesion: () => leerSesion(),
      guardarSesion: sesion => fijarSesionFamiliar(bode.almacen, bode.secretos, sesion),
      borrarSesion: () => quitarSesionFamiliar(bode.almacen, bode.secretos),
      autenticacion: crearAutenticacion(memoria.cliente),
      reloj: minutos.reloj,
      programador: minutos.programador,
    },
    avanzar: minutos.avanzar,
    bodega: bode,
    contarMe: () => memoria.pedidos.filter(pedido => pedido.url === '/api/auth/me').length,
  };
}

/** Con sesión, la bóveda se pre-carga UNA vez; después sólo se lee. */
function caciones(conSesion: boolean, bode: ReturnType<typeof bodega>): () => Promise<SesionFamiliar | null> {
  if (!conSesion) {
    return () => servirSesionFamiliar(bode.almacen, bode.secretos);
  }
  let precargada = false;
  return async () => {
    if (!precargada) {
      precargada = true;
      await fijarSesionFamiliar(bode.almacen, bode.secretos, SESION);
    }
    return servirSesionFamiliar(bode.almacen, bode.secretos);
  };
}

function meOk(): void {
  memoria.responder('GET /api/auth/me', 200, {
    user: { id: 'u1', email: 'ana@x.com', fullName: 'Ana María', role: 'CAREGIVER' },
  });
}

function meCerrada(): void {
  memoria.responder('GET /api/auth/me', 401, {
    error: { code: 'UNAUTHORIZED', message: 'La sesión no es válida' },
  });
}

describe('useArranqueFamiliar · el arranque asíncrono decide (S2, S13)', () => {
  it('antes de decidir hay un estado de carga: arrancando (G2)', () => {
    const n = nudo();
    const { result } = renderHook(() => useArranqueFamiliar(n.opciones));

    // La lectura de la bóveda corre async: el PRIMER estado existe y decide.
    // La mutación de estado inicial `login` queda roja acá.
    expect(result.current.arranque.tipo).toBe('arrancando');
  });

  it('sin sesión abre el login y no pregunta al servidor', async () => {
    const n = nudo();
    const { result } = renderHook(() => useArranqueFamiliar(n.opciones));

    await waitFor(() => expect(result.current.arranque.tipo).toBe('login'));
    expect(n.contarMe()).toBe(0);
  });

  it('con token vigente abre el panel y nunca el login (P1 T4)', async () => {
    const n = nudo(true);
    meOk();
    const { result } = renderHook(() => useArranqueFamiliar(n.opciones));

    await waitFor(() => expect(result.current.arranque.tipo).toBe('panel'));
    expect(n.contarMe()).toBeGreaterThanOrEqual(1);
    expect(result.current.arranque).toMatchObject({ tipo: 'panel', sesion: SESION });
  });

  it('con sesión revocada (sv inválido) limpia la bóveda y abre el login, sin bucle (P1 T5)', async () => {
    const n = nudo(true);
    meCerrada();
    const { result } = renderHook(() => useArranqueFamiliar(n.opciones));

    await waitFor(() => expect(result.current.arranque.tipo).toBe('login'));

    const despues = await n.opciones.leerSesion();
    expect(despues).toBeNull();
    expect(n.contarMe()).toBe(1);
  });

  it('una falla de red en el arranque NO borra la sesión: pide de nuevo (RG-4)', async () => {
    const n = nudo(true);
    memoria.cortar('GET /api/auth/me');
    const { result } = renderHook(() => useArranqueFamiliar(n.opciones));

    await waitFor(() => expect(result.current.arranque.tipo).toBe('errorArranque'));
    expect(await n.opciones.leerSesion()).toMatchObject({ token: SESION.token });

    act(() => {
      result.current.reintentarArranque();
    });
    meOk();
    await waitFor(() => expect(result.current.arranque.tipo).toBe('panel'));
  });
});

describe('useArranqueFamiliar · la salida ocurre aunque la limpieza falle (C2/G8)', () => {
  it('borrarSesion que rechaza en el arranque (sv inválido) ⇒ se llega igual al login (C2)', async () => {
    const n = nudo(true);
    meCerrada();
    // La limpieza que no puede escribir (como un Keystore real que se niega).
    n.opciones.borrarSesion = () => Promise.reject(new Error('el almacén rechazó el borrado'));
    const { result } = renderHook(() => useArranqueFamiliar(n.opciones));

    await waitFor(() => expect(result.current.arranque.tipo).toBe('login'), { timeout: 2000 });
    expect(n.contarMe()).toBe(1); // sin bucle
  });

  it('borrarSesion que rechaza al cerrar sesión ⇒ se llega igual al login (C2/G8)', async () => {
    const n = nudo(true);
    meOk();
    n.opciones.borrarSesion = () => Promise.reject(new Error('el almacén rechazó el borrado'));
    const { result } = renderHook(() => useArranqueFamiliar(n.opciones));
    await waitFor(() => expect(result.current.arranque.tipo).toBe('panel'));

    await act(async () => {
      await result.current.cerrarSesionYVolverAlLogin();
    });

    expect(result.current.arranque.tipo).toBe('login');
  });
});

describe('useArranqueFamiliar · login guarda en la bóveda del cuidador (P1 T1, S1)', () => {
  it('un login correcto termina en panel con el token en la bóveda', async () => {
    const n = nudo();
    memoria.responder('POST /api/auth/login', 200, {
      token: 'jwt-nuevo',
      user: { id: 'u1', email: 'ana@x.com', fullName: 'Ana María', role: 'CAREGIVER' },
    });
    const { result } = renderHook(() => useArranqueFamiliar(n.opciones));
    await waitFor(() => expect(result.current.arranque.tipo).toBe('login'));

    act(() => {
      result.current.login.enviar('ana@x.com', 'clave1234');
    });

    await waitFor(() => expect(result.current.arranque.tipo).toBe('panel'));
    const guardada = await servirSesionFamiliar(n.bodega.almacen, n.bodega.secretos);
    expect(guardada).toMatchObject({ token: 'jwt-nuevo' });
  });

  it('guardarSesion que rechaza ⇒ NUNCA panel: vuelve al login con el mensaje de la bóveda (C3/G7)', async () => {
    const n = nudo();
    memoria.responder('POST /api/auth/login', 200, {
      token: 'jwt-nuevo',
      user: { id: 'u1', email: 'ana@x.com', fullName: 'Ana María', role: 'CAREGIVER' },
    });
    n.opciones.guardarSesion = () => Promise.reject(new Error('el almacén de secretos rechazó el guardado'));
    const { result } = renderHook(() => useArranqueFamiliar(n.opciones));
    await waitFor(() => expect(result.current.arranque.tipo).toBe('login'));

    act(() => {
      result.current.login.enviar('ana@x.com', 'clave1234');
    });

    await waitFor(() => expect(result.current.login.estado.tipo).toBe('error'));
    expect(result.current.login.estado).toMatchObject({
      mensaje: MENSAJE_FALLO_GUARDANDO,
      salida: 'corregir',
    });
    // Sin sesión persistida NO se entra al panel (G7).
    expect(result.current.arranque.tipo).toBe('login');
    const guardada = await servirSesionFamiliar(n.bodega.almacen, n.bodega.secretos);
    expect(guardada).toBeNull();
  });
});

describe('useArranqueFamiliar · registro y 403 navegan a la pendiente (S5, S12)', () => {
  it('el 201 va a pendiente con el correo e verificationSent', async () => {
    const n = nudo();
    memoria.responder('POST /api/auth/register', 201, {
      user: { id: 'u1', email: 'ana@x.com', fullName: 'Ana María', role: 'CAREGIVER' },
      verificationSent: false,
    });
    const { result } = renderHook(() => useArranqueFamiliar(n.opciones));
    await waitFor(() => expect(result.current.arranque.tipo).toBe('login'));

    act(() => {
      result.current.login.irACrearCuenta();
    });
    await waitFor(() => expect(result.current.arranque.tipo).toBe('registro'));

    act(() => {
      result.current.registro.enviar('Ana María', 'Ana@X.com ', 'clave1234', true);
    });
    await waitFor(() =>
      expect(result.current.arranque).toMatchObject({
        tipo: 'pendiente',
        correo: 'ana@x.com',
        enviado: false,
      }),
    );
  });

  it('la 403_EMAIL_NOT_VERIFIED ofrece la salida: pendiente con el correo escrito', async () => {
    const n = nudo();
    memoria.responder('POST /api/auth/login', 403, {
      error: { code: 'EMAIL_NOT_VERIFIED', message: 'Verificá tu correo para entrar.' },
    });
    const { result } = renderHook(() => useArranqueFamiliar(n.opciones));
    await waitFor(() => expect(result.current.arranque.tipo).toBe('login'));

    act(() => {
      result.current.login.enviar('Ana@X.com ', 'clave1234');
    });
    await waitFor(() => expect(result.current.login.estado.tipo).toBe('error'));
    expect(result.current.login.estado).toMatchObject({ salida: 'verificar' });

    act(() => {
      result.current.login.irAVerificarCorreo();
    });
    await waitFor(() =>
      expect(result.current.arranque).toMatchObject({
        tipo: 'pendiente',
        correo: 'ana@x.com',
        enviado: true,
      }),
    );
  });
});

describe('useArranqueFamiliar · las salidas secundarias aterrizan en el login (C8)', () => {
  it('registro → «Ya tengo cuenta» vuelve al login sin matar la app', async () => {
    const n = nudo();
    const { result } = renderHook(() => useArranqueFamiliar(n.opciones));
    await waitFor(() => expect(result.current.arranque.tipo).toBe('login'));

    act(() => {
      result.current.login.irACrearCuenta();
    });
    await waitFor(() => expect(result.current.arranque.tipo).toBe('registro'));

    act(() => {
      result.current.registro.volverAlLogin();
    });
    await waitFor(() => expect(result.current.arranque.tipo).toBe('login'));
  });

  it('pendiente → «Ya tengo cuenta» vuelve al login sin matar la app', async () => {
    const n = nudo();
    memoria.responder('POST /api/auth/register', 201, {
      user: { id: 'u1', email: 'ana@x.com', fullName: 'Ana María', role: 'CAREGIVER' },
      verificationSent: true,
    });
    const { result } = renderHook(() => useArranqueFamiliar(n.opciones));
    await waitFor(() => expect(result.current.arranque.tipo).toBe('login'));

    act(() => {
      result.current.login.irACrearCuenta();
    });
    await waitFor(() => expect(result.current.arranque.tipo).toBe('registro'));

    act(() => {
      result.current.registro.enviar('Ana María', 'ana@x.com', 'clave1234', true);
    });
    await waitFor(() => expect(result.current.arranque.tipo).toBe('pendiente'));

    act(() => {
      result.current.pendiente.yaTengoCuenta();
    });
    await waitFor(() => expect(result.current.arranque.tipo).toBe('login'));
  });
});

describe('useArranqueFamiliar · el 401 del panel cierra la sesión y vuelve al login (S12, tramo B)', () => {
  it('el cierre limpia la bóveda del cuidador y aterriza en login, no vuelve al panel', async () => {
    const n = nudo(true);
    memoria.responder('GET /api/auth/me', 200, {
      user: { id: 'u1', email: 'ana@x.com', fullName: 'Ana María', role: 'CAREGIVER' },
    });
    // Con sesión, la bóveda guarda el JWT antes de arrancar.
    const { result } = renderHook(() => useArranqueFamiliar(n.opciones));
    await waitFor(() => expect(result.current.arranque.tipo).toBe('panel'));

    // La bóveda tiene la sesión guardada: el cierre debe vaciarla entera.
    const antes = await servirSesionFamiliar(n.bodega.almacen, n.bodega.secretos);
    expect(antes).not.toBeNull();

    await act(async () => {
      await result.current.cerrarSesionYVolverAlLogin();
    });

    await waitFor(() => expect(result.current.arranque.tipo).toBe('login'));
    expect(await servirSesionFamiliar(n.bodega.almacen, n.bodega.secretos)).toBeNull();
  });
});
