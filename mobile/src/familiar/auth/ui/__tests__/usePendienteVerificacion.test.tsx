import { renderHook, act, waitFor } from '@testing-library/react-native';
import type { OpcionesUsePendienteVerificacion } from '../usePendienteVerificacion';
import { usePendienteVerificacion } from '../usePendienteVerificacion';
import { errorDe, relojYprogramador } from '../../__tests__/soporte';

/**
 * P3 (S7, S8): registro ⇒ pantalla pendiente; reenvío con cuenta regresiva
 * de reloj inyectado y sin reintentos por detrás; canje válido ⇒ confirmado;
 * enlace vencido y ya usado ⇒ el MISMO mensaje. El canje queda 🔴 bloqueado
 * por R4 (no hay deep link): la máquina sí existe, nada la consume todavía.
 */

const MENSAJE_429 =
  'Pediste demasiados enlaces de verificación. Esperá unos minutos antes de pedir otro.';
const MENSAJE_ENLACE = 'El enlace de verificación no es válido o ya venció.';

function nudo(o: { falloReenvio?: unknown; falloCanje?: unknown } = {}): {
  opciones: OpcionesUsePendienteVerificacion;
  avanzar: (ms: number) => void;
  reenvios: string[];
} {
  const minutos = relojYprogramador();
  const reenvios: string[] = [];
  const opciones: OpcionesUsePendienteVerificacion = {
    correo: 'ana@x.com',
    enviado: true,
    reenviar: jest.fn(correo => {
      reenvios.push(correo);
      return o.falloReenvio === undefined ? Promise.resolve() : Promise.reject(o.falloReenvio);
    }),
    verificar: jest.fn(() =>
      o.falloCanje === undefined
        ? Promise.resolve({
            user: { id: 'u1', email: 'ana@x.com', fullName: 'Ana María', emailVerified: true },
          })
        : Promise.reject(o.falloCanje),
    ),
    reloj: minutos.reloj,
    programador: minutos.programador,
    alEntrar: jest.fn(),
  };
  return { opciones, avanzar: minutos.avanzar, reenvios };
}

describe('usePendienteVerificacion · estado pendiente del registro (S7, RF-3.1)', () => {
  it('arranca pendiente y con el correo que el registro dijo', () => {
    const n = nudo();
    const { result } = renderHook(() => usePendienteVerificacion(n.opciones));

    expect(result.current.estado).toEqual({ tipo: 'pendiente', enviado: true });
  });

  it('cuando el envío del registro falló, el estado lo dice y no mentir con el texto', () => {
    const n = nudo();
    const opciones = { ...n.opciones, enviado: false };
    const { result } = renderHook(() => usePendienteVerificacion(opciones));

    expect(result.current.estado).toEqual({ tipo: 'pendiente', enviado: false });
  });
});

describe('usePendienteVerificacion · reenvío bajo contrato (S8)', () => {
  it('un reenvío aceptado vuelve al estado pendiente y sólo llamó una vez', async () => {
    const n = nudo();
    const { result } = renderHook(() => usePendienteVerificacion(n.opciones));

    act(() => {
      result.current.pedirOtroEnlace();
    });
    await waitFor(() => expect(result.current.estado.tipo).toBe('pendiente'));

    expect(n.reenvios).toEqual(['ana@x.com']);
    expect(n.opciones.reenviar).toHaveBeenCalledTimes(1);
  });

  it('el cuarto intento: mensaje del contrato, botón bloqueado y cuenta de 3600', async () => {
    const n = nudo({ falloReenvio: errorDe(429, 'TOO_MANY_REQUESTS', MENSAJE_429, { retryAfterSeconds: 3600 }) });
    const { result } = renderHook(() => usePendienteVerificacion(n.opciones));

    act(() => {
      result.current.pedirOtroEnlace();
    });
    await waitFor(() => expect(result.current.estado.tipo).toBe('error'));

    expect(result.current.estado).toEqual({ tipo: 'error', mensaje: MENSAJE_429, bloqueado: true });
    expect(result.current.restante).toBe(3600);
  });

  it('ningún reintento por detrás mientras la ventana vela (RF-3.2)', async () => {
    const n = nudo({ falloReenvio: errorDe(429, 'TOO_MANY_REQUESTS', MENSAJE_429, { retryAfterSeconds: 3600 }) });
    const { result } = renderHook(() => usePendienteVerificacion(n.opciones));

    act(() => {
      result.current.pedirOtroEnlace();
    });
    await waitFor(() => expect(result.current.restante).toBe(3600));

    act(() => n.avanzar(1_000));
    act(() => n.avanzar(100_000));
    act(() => n.avanzar(1_000_000));

    expect(n.opciones.reenviar).toHaveBeenCalledTimes(1);
  });

  it('al vencer la ventana, el botón vuelve a estar disponible', async () => {
    const n = nudo({ falloReenvio: errorDe(429, 'TOO_MANY_REQUESTS', MENSAJE_429, { retryAfterSeconds: 3600 }) });
    const { result } = renderHook(() => usePendienteVerificacion(n.opciones));

    act(() => {
      result.current.pedirOtroEnlace();
    });
    await waitFor(() => expect(result.current.restante).toBe(3600));

    act(() => n.avanzar(3_600_000));
    await waitFor(() => {
      expect(result.current.restante).toBeNull();
      expect(result.current.estado).toEqual({ tipo: 'pendiente', enviado: true });
    });
  });
});

describe('usePendienteVerificacion · el canje y su límite (S7, S8, S9)', () => {
  it('canje válido ⇒ estado confirmado, que ofrece entrar sin iniciar sesión (S7)', async () => {
    const n = nudo();
    const { result } = renderHook(() => usePendienteVerificacion(n.opciones));

    act(() => {
      result.current.canjearEnlace('token-en-claro');
    });
    await waitFor(() => expect(result.current.estado.tipo).toBe('confirmado'));
  });

  it('enlace vencido y enlace ya usado muestran el mismo mensaje (S8)', async () => {
    // El contrato devuelve la MISMA frase para los cuatro motivos. El test
    // pincha que la pantalla ve una sola, no importa por qué falló.
    // El sobre del contrato es idéntico para los cuatro motivos: la pantalla
    // debe ver lo mismo en los dos casos.
    const vencido = nudo({ falloCanje: errorDe(400, 'INVALID_TOKEN', MENSAJE_ENLACE) });
    const usado = nudo({ falloCanje: errorDe(400, 'INVALID_TOKEN', MENSAJE_ENLACE) });
    const { result: vistaVencido } = renderHook(() => usePendienteVerificacion(vencido.opciones));
    const { result: vistaUsado } = renderHook(() => usePendienteVerificacion(usado.opciones));

    act(() => {
      vistaVencido.current.canjearEnlace('token-vencido');
    });
    await waitFor(() => expect(vistaVencido.current.estado.tipo).toBe('error'));

    act(() => {
      vistaUsado.current.canjearEnlace('token-ya-usado');
    });
    await waitFor(() => expect(vistaUsado.current.estado.tipo).toBe('error'));

    expect(vistaVencido.current.estado).toEqual(vistaUsado.current.estado);
    expect((vistaVencido.current.estado as { mensaje: string }).mensaje).toBe(MENSAJE_ENLACE);
  });

  it('un canje rechazado no bloquea la ventana del reenvío', async () => {
    const n = nudo({ falloCanje: errorDe(400, 'INVALID_TOKEN', MENSAJE_ENLACE) });
    const { result } = renderHook(() => usePendienteVerificacion(n.opciones));

    act(() => {
      result.current.canjearEnlace('token');
    });
    await waitFor(() => expect(result.current.estado.tipo).toBe('error'));

    expect(result.current.estado).toEqual({ tipo: 'error', mensaje: MENSAJE_ENLACE, bloqueado: false });
    expect(result.current.restante).toBeNull();
  });
});
