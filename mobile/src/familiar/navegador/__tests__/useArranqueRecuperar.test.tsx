import { act, renderHook, waitFor } from '@testing-library/react-native';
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
  quitarSesionFamiliar,
  servirSesionFamiliar,
  type SesionFamiliar,
} from '../../../compartido/sesion/sesionFamiliar';
import { clienteMemoria, relojYprogramador } from '../../auth/__tests__/soporte';
import { crearAutenticacion } from '../../auth/datos/autenticacionApi';
import type { PuertosArranqueFamiliar } from '../useArranqueFamiliar';
import { useArranqueFamiliar } from '../useArranqueFamiliar';

/**
 * T4 · la recuperación dentro del arranque (S2, S3, S9): el login ofrece
 * ir a pedir el enlace; la pantalla de la clave nueva se abre con el
 * token (hoy inyectado — el deep link espera R4); al éxito la bóveda del
 * cuidador se limpia y el arranque vuelve al login (RF-4.3).
 */

const SESION: SesionFamiliar = {
  token: 'jwt-viejo',
  usuario: { id: 'u1', email: 'ana@x.com', fullName: 'Ana María' },
};

let memoria: ReturnType<typeof clienteMemoria>;

beforeEach(() => {
  memoria = clienteMemoria();
});

interface Nudo {
  opciones: PuertosArranqueFamiliar;
  avanzar: (ms: number) => void;
  bodega: { almacen: Almacen; secretos: AlmacenSecretos };
}

function nudo(): Nudo {
  const bodega = { almacen: crearAlmacenEnMemoria(), secretos: crearAlmacenSecretosEnMemoria() };
  const tic = relojYprogramador();
  return {
    opciones: {
      leerSesion: () => servirSesionFamiliar(bodega.almacen, bodega.secretos),
      guardarSesion: sesion => fijarSesionFamiliar(bodega.almacen, bodega.secretos, sesion),
      borrarSesion: () => quitarSesionFamiliar(bodega.almacen, bodega.secretos),
      autenticacion: crearAutenticacion(memoria.cliente),
      reloj: tic.reloj,
      programador: tic.programador,
    },
    avanzar: tic.avanzar,
    bodega,
  };
}

describe('useArranqueFamiliar · la ruta de la recuperación (S2, S3, S9)', () => {
  it('el login ofrece ir a pedir el enlace; volver regresa al login (S9)', async () => {
    const n = nudo();
    const { result } = renderHook(() => useArranqueFamiliar(n.opciones));

    await waitFor(() => expect(result.current.arranque.tipo).toBe('login'));

    act(() => {
      result.current.login.irAOlvidarClave();
    });
    expect(result.current.arranque.tipo).toBe('olvido');
    expect('restante' in result.current.olvido).toBe(true);

    act(() => {
      result.current.olvido.volverAlLogin();
    });
    expect(result.current.arranque.tipo).toBe('login');
  });

  it('la pantalla de la clave nueva abre con el token inyectado (S9)', async () => {
    const n = nudo();
    const { result } = renderHook(() => useArranqueFamiliar(n.opciones));

    await waitFor(() => expect(result.current.arranque.tipo).toBe('login'));

    act(() => {
      result.current.abrirConToken('tok-del-enlace');
    });

    expect(result.current.arranque).toEqual({ tipo: 'nuevaClave', token: 'tok-del-enlace' });
  });

  it('el 202 del enlace está listo en el puerto de la pantalla (S1)', async () => {
    memoria.responder('POST /api/auth/forgot-password', 202, { accepted: true });
    const n = nudo();
    const { result } = renderHook(() => useArranqueFamiliar(n.opciones));
    await waitFor(() => expect(result.current.arranque.tipo).toBe('login'));
    act(() => {
      result.current.login.irAOlvidarClave();
    });

    act(() => {
      result.current.olvido.enviar('Ana@X.com');
    });

    await waitFor(() => expect(result.current.olvido.estado.tipo).toBe('enviado'));
  });

  it('al fijar la clave, la bóveda se limpia y el arranque vuelve al login (S3, S5)', async () => {
    memoria.responder('POST /api/auth/reset-password', 200, { reset: true });
    memoria.responder(
      'GET /api/auth/me',
      200,
      { user: { id: 'u1', email: 'ana@x.com', fullName: 'Ana María', role: 'CAREGIVER' } },
    );
    const n = nudo();
    // La bóveda pre-cargada: una sesión que el éxito de la clave debe borrar (S3).
    await fijarSesionFamiliar(n.bodega.almacen, n.bodega.secretos, SESION);
    const { result } = renderHook(() => useArranqueFamiliar(n.opciones));

    // El arranque precarga la sesión: espera el panel antes de la clave.
    await waitFor(() => expect(result.current.arranque.tipo).toBe('panel'));

    act(() => {
      result.current.abrirConToken('tok-del-enlace');
    });

    act(() => {
      result.current.nuevaClave.enviar('clave1234');
    });

    await waitFor(() => expect(result.current.arranque.tipo).toBe('login'));
    await expect(servirSesionFamiliar(n.bodega.almacen, n.bodega.secretos)).resolves.toBeNull();
  });
});
