import { act, renderHook, waitFor } from '@testing-library/react-native';
import { ErrorDelContrato, ErrorSinConexion } from '../../../../compartido/http/errores';
import { useNuevaClave } from '../useNuevaClave';

/**
 * Gancho P4b (S2, S5, S6, S8). RF-4.2 tomado al pie: llama al endpoint
 * UNA sola vez por entrada — la clave es el enlace: un rechazo del
 * contrato cierra la entrada (el mismo token volvería a fallar igual),
 * mientras un fallo de transporte invita a reintentar. La regla de la
 * clave se ayuda en casa con la MISMA frase del registro (S8).
 */

function gancho(
  fijarClave: (token: string, clave: string) => Promise<void> = () => Promise.resolve(),
  alExito: () => void = () => undefined,
) {
  return renderHook(() =>
    useNuevaClave({ fijarNuevaClave: fijarClave, alExito, token: 'tok-del-enlace' }),
  );
}

describe('useNuevaClave · la red sale sólo con una clave que cumple (S8)', () => {
  it('una clave débil no sale a la red yrecibe la frase de ayuda', () => {
    const fijarClave = jest.fn(() => Promise.resolve());
    const { result } = gancho(fijarClave);

    act(() => {
      result.current.enviar('corta');
    });

    expect(fijarClave).not.toHaveBeenCalled();
    expect(result.current.estado).toEqual({
      tipo: 'error',
      mensaje: 'La clave necesita al menos 8 caracteres, con una letra y un número.',
    });
  });

  it('con la clave valida, el puerto recibe el token y la clave (S2)', async () => {
    const fijarClave = jest.fn(() => Promise.resolve());
    const { result } = gancho(fijarClave);

    act(() => {
      result.current.enviar('clave1234');
    });

    await waitFor(() => expect(result.current.estado.tipo).toBe('exito'));
    expect(fijarClave).toHaveBeenCalledWith('tok-del-enlace', 'clave1234');
  });
});

describe('useNuevaClave · llam al endpoint una sola vez (RF-4.2)', () => {
  it('el éxito cierra la entrada: el segundo envío no vuelve a la red y avisa una vez (S5)', async () => {
    const fijarClave = jest.fn(() => Promise.resolve());
    const alExito = jest.fn();
    const { result } = gancho(fijarClave, alExito);

    act(() => {
      result.current.enviar('clave1234');
    });
    await waitFor(() => expect(result.current.estado.tipo).toBe('exito'));

    act(() => {
      result.current.enviar('clave1234');
    });

    expect(fijarClave).toHaveBeenCalledTimes(1);
    expect(alExito).toHaveBeenCalledTimes(1);
  });

  it('un rechazo del contrato cierra la entrada: el mismo enlace no volvería a servir (S6)', async () => {
    const fijarClave = jest.fn(() =>
      Promise.reject(new ErrorDelContrato(400, {
        error: { code: 'INVALID_TOKEN', message: 'El enlace no sirve' },
      })),
    );
    const { result } = gancho(fijarClave);

    act(() => {
      result.current.enviar('clave1234');
    });
    await waitFor(() => expect(result.current.estado).toEqual({
      tipo: 'error',
      mensaje: 'El enlace no sirve',
    }));

    act(() => {
      result.current.enviar('clave1234');
    });

    expect(fijarClave).toHaveBeenCalledTimes(1);
  });

  it('un fallo de transporte sí permite reintentar: no es culpa del enlace', async () => {
    let viajes = 0;
    const fijarClave = jest.fn(() => {
      viajes += 1;
      return viajes === 1
        ? Promise.reject(new ErrorSinConexion('sin conexión'))
        : Promise.resolve();
    });
    const { result } = gancho(fijarClave);

    act(() => {
      result.current.enviar('clave1234');
    });
    await waitFor(() => expect(result.current.estado).toEqual({
      tipo: 'error',
      mensaje: 'sin conexión',
    }));

    act(() => {
      result.current.enviar('clave1234');
    });

    await waitFor(() => expect(result.current.estado.tipo).toBe('exito'));
    expect(fijarClave).toHaveBeenCalledTimes(2);
  });

  it('mientras la primera llamada vuela, el segundo envío no sale', () => {
    const fijarClave = jest.fn(() => new Promise<void>(() => undefined));
    const { result } = gancho(fijarClave);

    act(() => {
      result.current.enviar('clave1234');
    });
    act(() => {
      result.current.enviar('clave1234');
    });

    expect(fijarClave).toHaveBeenCalledTimes(1);
    expect(result.current.estado).toEqual({ tipo: 'enviando' });
  });
});
