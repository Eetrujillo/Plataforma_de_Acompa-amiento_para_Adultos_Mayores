import { renderHook, act, waitFor } from '@testing-library/react-native';
import { ErrorSinConexion } from '../../../../compartido/http/errores';
import type { SesionRecibida } from '../../datos/puertoAutenticacion';
import {
  MENSAJE_FALLO_GUARDANDO,
  type OpcionesUseLoginFamiliar,
  useLoginFamiliar,
} from '../useLoginFamiliar';
import { errorDe, relojYprogramador } from '../../__tests__/soporte';

/**
 * P1 (S10, S11, S12, RFN-1.3): la 401 genérica, los dos 429 con su cuenta
 * regresiva distinta y la 403 con su salida propia. Reloj y programador
 * inyectados (T7); ningún reintento por detrás.
 */

const RESPUESTA: SesionRecibida = {
  token: 'jwt-del-cuidador',
  user: { id: 'u1', email: 'ana@x.com', fullName: 'Ana María' },
};

const MENSAJE_401 = 'Credenciales inválidas';
const MENSAJE_BLOQUEO =
  'Bloqueamos tu cuenta por demasiados intentos fallidos. Esperá unos minutos antes de volver a intentar.';
const MENSAJE_RED =
  'Demasiados intentos desde tu conexión. Esperá unos minutos antes de volver a intentar.';
const MENSAJE_VERIFICAR = 'Verificá tu correo para entrar.';

function nudo(fallo?: unknown): {
  opciones: OpcionesUseLoginFamiliar;
  avanzar: (ms: number) => void;
  entradas: SesionRecibida[];
} {
  const relojDoble = relojYprogramador();
  const entradas: SesionRecibida[] = [];
  const opciones: OpcionesUseLoginFamiliar = {
    iniciarSesion: jest.fn(() =>
      fallo === undefined ? Promise.resolve(RESPUESTA) : Promise.reject(fallo),
    ),
    alIniciarSesion: jest.fn(sesion => {
      entradas.push(sesion);
    }),
    reloj: relojDoble.reloj,
    programador: relojDoble.programador,
  };
  return { opciones, avanzar: relojDoble.avanzar, entradas };
}

describe('useLoginFamiliar · el éxito exige la sesión persistida (C3/G7)', () => {
  it('guardarSesion que rechaza ⇒ NUNCA exito: vuelve con el mensaje de la bóveda, no «sin conexión»', async () => {
    const relojDoble = relojYprogramador();
    const { result } = renderHook(() =>
      useLoginFamiliar({
        iniciarSesion: jest.fn(() => Promise.resolve(RESPUESTA)),
        alIniciarSesion: jest.fn(() => Promise.reject(new Error('el almacén de secretos rechazó el guardado del token'))),
        reloj: relojDoble.reloj,
        programador: relojDoble.programador,
      }),
    );

    act(() => {
      result.current.enviar('ana@x.com', 'clave1234');
    });
    await waitFor(() => expect(result.current.estado.tipo).toBe('error'));

    expect(result.current.estado).toEqual({
      tipo: 'error',
      mensaje: MENSAJE_FALLO_GUARDANDO,
      salida: 'corregir',
      bloqueado: false,
    });
  });

  it('mientras la sesión se guarda hay texto (`guardando`), no un exito prematuro (C3)', async () => {
    const relojDoble = relojYprogramador();
    let liberarGuardado: () => void = () => undefined;
    const sesionGuardada = new Promise<void>(resolver => {
      liberarGuardado = resolver;
    });
    const { result } = renderHook(() =>
      useLoginFamiliar({
        iniciarSesion: jest.fn(() => Promise.resolve(RESPUESTA)),
        alIniciarSesion: () => sesionGuardada,
        reloj: relojDoble.reloj,
        programador: relojDoble.programador,
      }),
    );

    act(() => {
      result.current.enviar('ana@x.com', 'clave1234');
    });
    await waitFor(() => expect(result.current.estado.tipo).toBe('guardando'));
    expect(result.current.estado).not.toMatchObject({ tipo: 'exito' });

    act(() => {
      liberarGuardado();
    });
    await waitFor(() => expect(result.current.estado.tipo).toBe('exito'));
  });
});

describe('useLoginFamiliar · durante el bloqueo no se disparan pedidos (C4)', () => {
  it('con el bloqueo vigente, `enviar` no hace nada: cero POST (C4)', async () => {
    const n = nudo(errorDe(429, 'ACCOUNT_LOCKED', MENSAJE_BLOQUEO, { retryAfterSeconds: 900 }));
    const { result } = renderHook(() => useLoginFamiliar(n.opciones));

    act(() => {
      result.current.enviar('ana@x.com', 'otra-clave');
    });
    await waitFor(() => expect(result.current.restante).toBe(900));
    expect(result.current.estado).toMatchObject({ bloqueado: true });

    act(() => n.avanzar(1_000));
    act(() => {
      result.current.enviar('ana@x.com', 'otra-clave');
      result.current.enviar('ana@x.com', 'otra-clave');
    });

    expect(n.opciones.iniciarSesion).toHaveBeenCalledTimes(1);
  });
});

describe('useLoginFamiliar · el 401 es UNA frase genérica, sin campo (S10)', () => {
  it('un 401 muestra «Credenciales inválidas» sin bloqueo ni salida extra', async () => {
    const n = nudo(errorDe(401, 'UNAUTHORIZED', MENSAJE_401));
    const { result } = renderHook(() => useLoginFamiliar(n.opciones));

    act(() => {
      result.current.enviar('ana@x.com', 'otra-clave');
    });
    await waitFor(() => expect(result.current.estado.tipo).toBe('error'));

    expect(result.current.estado).toEqual({
      tipo: 'error',
      mensaje: MENSAJE_401,
      salida: 'corregir',
      bloqueado: false,
    });
    expect(result.current.restante).toBeNull();
  });
});

describe('useLoginFamiliar · los dos bloqueos son distintos y con cuenta (S11)', () => {
  it('el 429 de cuenta bloqueada muestra su mensaje y arranca en 900 (≈15:00)', async () => {
    const n = nudo(errorDe(429, 'ACCOUNT_LOCKED', MENSAJE_BLOQUEO, { retryAfterSeconds: 900 }));
    const { result } = renderHook(() => useLoginFamiliar(n.opciones));

    act(() => {
      result.current.enviar('ana@x.com', 'otra-clave');
    });
    await waitFor(() => expect(result.current.estado.tipo).toBe('error'));

    expect(result.current.estado).toMatchObject({ mensaje: MENSAJE_BLOQUEO, bloqueado: true });
    expect(result.current.restante).toBe(900);
  });

  it('la cuenta corre con el reloj inyectado y al agotarse libera el formulario', async () => {
    const n = nudo(errorDe(429, 'ACCOUNT_LOCKED', MENSAJE_BLOQUEO, { retryAfterSeconds: 900 }));
    const { result } = renderHook(() => useLoginFamiliar(n.opciones));

    act(() => {
      result.current.enviar('ana@x.com', 'otra-clave');
    });
    await waitFor(() => expect(result.current.restante).toBe(900));

    act(() => n.avanzar(61_000));
    await waitFor(() => expect(result.current.restante).toBe(839));

    act(() => n.avanzar(900_000));
    await waitFor(() => {
      expect(result.current.restante).toBeNull();
      expect(result.current.estado.tipo).toBe('escribiendo');
    });
  });

  it('el 429 de cuenta bloqueada SIN ventana en el sobre usa el criterio del contrato: 900 (G6)', async () => {
    const n = nudo(errorDe(429, 'ACCOUNT_LOCKED', MENSAJE_BLOQUEO));
    const { result } = renderHook(() => useLoginFamiliar(n.opciones));

    act(() => {
      result.current.enviar('ana@x.com', 'otra-clave');
    });
    await waitFor(() => expect(result.current.estado.tipo).toBe('error'));

    expect(result.current.estado).toMatchObject({ mensaje: MENSAJE_BLOQUEO, bloqueado: true });
    // RF-1.4: ~15:00, no otro tope (la mutación de 60 queda roja).
    expect(result.current.restante).toBe(900);
  });

  it('el 429 de red muestra SU mensaje (distinto) y SU propia ventana', async () => {
    const n = nudo(errorDe(429, 'TOO_MANY_REQUESTS', MENSAJE_RED, { retryAfterSeconds: 900 }));
    const { result } = renderHook(() => useLoginFamiliar(n.opciones));

    act(() => {
      result.current.enviar('ana@x.com', 'otra-clave');
    });
    await waitFor(() => expect(result.current.estado.tipo).toBe('error'));

    expect(result.current.estado).toMatchObject({ mensaje: MENSAJE_RED });
    expect(result.current.estado).not.toMatchObject({ mensaje: MENSAJE_BLOQUEO });
    expect(result.current.restante).toBe(900);
  });
});

describe('useLoginFamiliar · un 400 de formato tiene su camino (RF-1.6/G9)', () => {
  it('400 INVALID_EMAIL muestra el mensaje del sobre, sin pista de campo ni bloqueo (G9)', async () => {
    const n = nudo(errorDe(400, 'INVALID_EMAIL', 'El correo no tiene el formato valido'));
    const { result } = renderHook(() => useLoginFamiliar(n.opciones));

    act(() => {
      result.current.enviar('ana@x.com', 'clave1234');
    });
    await waitFor(() => expect(result.current.estado.tipo).toBe('error'));

    expect(result.current.estado).toEqual({
      tipo: 'error',
      mensaje: 'El correo no tiene el formato valido',
      salida: 'corregir',
      bloqueado: false,
    });
    expect(result.current.restante).toBeNull();
  });
});

describe('useLoginFamiliar · la 403 tiene su propia salida (S12)', () => {
  it('EMAIL_NOT_VERIFIED ofrece ir a verificar, sin iniciar sesión y sin racha limpiada', async () => {
    const n = nudo(errorDe(403, 'EMAIL_NOT_VERIFIED', MENSAJE_VERIFICAR));
    const { result } = renderHook(() => useLoginFamiliar(n.opciones));

    act(() => {
      result.current.enviar('Ana@X.com ', 'clave1234');
    });
    await waitFor(() => expect(result.current.estado.tipo).toBe('error'));

    expect(result.current.estado).toEqual({
      tipo: 'error',
      mensaje: MENSAJE_VERIFICAR,
      salida: 'verificar',
      bloqueado: false,
      correoParaVerificar: 'ana@x.com',
    });
    expect(result.current.restante).toBeNull();
  });
});

describe('useLoginFamiliar · éxito y demás estados (RG-4)', () => {
  it('200 entrega token y usuario a la sesión del navegador, sin inventar nada', async () => {
    const n = nudo();
    const { result } = renderHook(() => useLoginFamiliar(n.opciones));

    act(() => {
      result.current.enviar('ana@x.com', 'clave1234');
    });
    await waitFor(() => expect(result.current.estado.tipo).toBe('exito'));

    expect(n.entradas).toEqual([RESPUESTA]);
    expect(n.opciones.iniciarSesion).toHaveBeenCalledTimes(1);
  });

  it('sin red: el sobre no existe y la frase es la del transporte', async () => {
    const n = nudo(new ErrorSinConexion());
    const { result } = renderHook(() => useLoginFamiliar(n.opciones));

    act(() => {
      result.current.enviar('ana@x.com', 'clave1234');
    });
    await waitFor(() => expect(result.current.estado.tipo).toBe('error'));

    expect(result.current.estado).toMatchObject({ mensaje: 'sin conexión', salida: 'corregir' });
  });

  it('mientras el pedido vuela, no acepta un segundo envío (RFN-1.3)', async () => {
    const relojDoble = relojYprogramador();
    const iniciarSesion = jest.fn(
      () => new Promise<SesionRecibida>(() => undefined), // nunca resuelve
    );
    const { result } = renderHook(() =>
      useLoginFamiliar({
        iniciarSesion,
        alIniciarSesion: jest.fn(),
        reloj: relojDoble.reloj,
        programador: relojDoble.programador,
      }),
    );

    act(() => {
      result.current.enviar('ana@x.com', 'clave1234');
      result.current.enviar('ana@x.com', 'clave1234');
    });

    expect(iniciarSesion).toHaveBeenCalledTimes(1);
    expect(result.current.estado.tipo).toBe('enviando');
  });
});
