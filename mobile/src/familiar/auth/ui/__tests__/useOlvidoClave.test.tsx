import { act, renderHook, waitFor } from '@testing-library/react-native';
import { ErrorDelContrato, ErrorSinConexion } from '../../../../compartido/http/errores';
import { relojYprogramador } from '../../__tests__/soporte';
import { useOlvidoClave } from '../useOlvidoClave';

/**
 * Gancho P4a (S1, S4, S7): el 202 es SIEMPRE igual —exista o no el
 * correo— y el estado de éxito no dice si la cuenta existe. El 429 corre
 * SU ventana con el reloj inyectado; un 400 muestra SU mensaje. RG-2:
 * ningún mensaje se inventa acá.
 */

const AVANZA = relojYprogramador();

function gancho(
  pedirEnlace: (correo: string) => Promise<void> = () => Promise.resolve(),
) {
  return renderHook(() =>
    useOlvidoClave({
      pedirEnlaceClave: pedirEnlace,
      reloj: AVANZA.reloj,
      programador: AVANZA.programador,
    }),
  );
}

describe('useOlvidoClave · el 202 es el mismo para todos y no interpreta (S1, S4)', () => {
  it('el envío pasa por el puerto con el correo y termina en «enviado»', async () => {
    const pedidos: string[] = [];
    const pedirEnlace = (correo: string): Promise<void> => {
      pedidos.push(correo);
      return Promise.resolve();
    };
    const { result } = gancho(pedirEnlace);

    act(() => {
      result.current.enviar('Ana@X.com ');
    });

    await waitFor(() => expect(result.current.estado.tipo).toBe('enviado'));
    expect(pedidos).toEqual(['Ana@X.com ']);
  });

  it('cuenta inexistente y cuenta real terminan en el mismo estado «enviado» (S4)', async () => {
    const primera = gancho();
    act(() => {
      primera.result.current.enviar('nadie@x.com');
    });
    await waitFor(() => expect(primera.result.current.estado.tipo).toBe('enviado'));

    const segunda = gancho();
    act(() => {
      segunda.result.current.enviar('ana@x.com');
    });
    await waitFor(() => expect(segunda.result.current.estado.tipo).toBe('enviado'));
    expect(segunda.result.current.estado).toEqual(primera.result.current.estado);
  });

  it('no hay doble envío: mientras vuela el pedido, el segundo no sale', async () => {
    const pedirEnlace = jest.fn(() => new Promise<void>(() => undefined));
    const { result } = gancho(pedirEnlace);

    act(() => {
      result.current.enviar('ana@x.com');
    });
    act(() => {
      result.current.enviar('ana@x.com');
    });

    expect(pedirEnlace).toHaveBeenCalledTimes(1);
    expect(result.current.estado.tipo).toBe('enviando');
  });
});

describe('useOlvidoClave · el sobre del contrato manda en los fallos (S7, RG-2)', () => {
  it('el 400 de formato muestra el mensaje del sobre y vuelve a estar disponible', async () => {
    const pedirEnlace = jest.fn(() =>
      Promise.reject(new ErrorDelContrato(400, {
        error: { code: 'INVALID_EMAIL', message: 'El correo no cumple el formato' },
      })),
    );
    const { result } = gancho(pedirEnlace);

    act(() => {
      result.current.enviar('no-es-correo');
    });

    await waitFor(() => expect(result.current.estado).toEqual({
      tipo: 'error',
      mensaje: 'El correo no cumple el formato',
      bloqueado: false,
    }));
    expect(pedirEnlace).toHaveBeenCalledWith('no-es-correo');
  });

  it('el 429 corre su ventana con el reloj inyectado y bloquea mientras dura', async () => {
    const pedirEnlace = jest.fn(() =>
      Promise.reject(new ErrorDelContrato(429, {
        error: {
          code: 'TOO_MANY_REQUESTS',
          message: 'Muchos pedidos',
          details: { retryAfterSeconds: 60 },
        },
      })),
    );
    const { result } = gancho(pedirEnlace);

    act(() => {
      result.current.enviar('ana@x.com');
    });

    await waitFor(() => expect(result.current.estado).toEqual({
      tipo: 'error',
      mensaje: 'Muchos pedidos',
      bloqueado: true,
    }));
    expect(result.current.restante).toBe(60);
  });

  it('sin sobre del contrato (sin conexión) la frase es del transporte e invita a reintentar', async () => {
    const pedirEnlace = jest.fn(() =>
      Promise.reject(new ErrorSinConexion('sin conexión')),
    );
    const { result } = gancho(pedirEnlace);

    act(() => {
      result.current.enviar('ana@x.com');
    });

    await waitFor(() => expect(result.current.estado).toEqual({
      tipo: 'error',
      mensaje: 'sin conexión',
      bloqueado: false,
    }));
  });
});

describe('useOlvidoClave · volver a casa al perder la vista', () => {
  it('reiniciar deja el estado escribirando de nuevo', async () => {
    const { result } = gancho();
    act(() => {
      result.current.enviar('ana@x.com');
    });
    await waitFor(() => expect(result.current.estado.tipo).toBe('enviado'));

    act(() => {
      result.current.reiniciar();
    });

    expect(result.current.estado).toEqual({ tipo: 'escribiendo' });
  });
});
