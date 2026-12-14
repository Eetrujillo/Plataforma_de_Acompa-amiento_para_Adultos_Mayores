import { act, renderHook } from '@testing-library/react-native';
import { clienteMemoria } from '../../../auth/__tests__/soporte';
import { crearSos } from '../../datos/sosApi';
import type { AlertaSos } from '../../../../compartido/realtime/puertoRealtime';
import type { AvisoSos, EstadoCanal, PuertoRealtime } from '../../../../compartido/realtime/puertoRealtime';
import { useCentroAlertas, type PuertosCentroAlertas } from '../useCentroAlertas';

/**
 * El gancho del centro de alertas (P22 · T2): el HTTP es la verdad (S1) y
 * el canal la ACELERA (S2, D3) — un aviso `activated` la muestra al
 * instante sin releer, un `attended` la deja de mostrar, y un canal caído
 * NO borra lo que ya leyó por HTTP: la pantalla sigue con su lectura y lo
 * dice en el estado del canal (S3).
 */

const SENIOR = '507f1f77bcf86cd799439011';
const RUTA_LEER = `/api/seniors/${SENIOR}/sos`;
const RUTA_ATENDER = `/api/seniors/${SENIOR}/sos/attend`;

const ALERTA: AlertaSos = {
  id: '6710f2a41b2c3d4e5f607182',
  seniorId: SENIOR,
  status: 'ACTIVE',
  activatedAt: '2025-12-31T23:59:58.000Z',
  reportedAt: '2026-01-01T00:00:00.123Z',
};

function canalDeMentira(): {
  puerto: PuertoRealtime;
  emitirSos(aviso: AvisoSos): void;
  cambiarCanal(estado: EstadoCanal): void;
  sosActivo(): boolean;
} {
  let alSos: ((aviso: AvisoSos) => void) | null = null;
  let alCanal: ((estado: EstadoCanal) => void) | null = null;
  return {
    puerto: {
      suscribirAlSos(alRecibir) {
        alSos = alRecibir;
        return () => {
          alSos = null;
        };
      },
      suscribirAlDispositivo() {
        return () => {};
      },
      suscribirAlCanal(alCambiar) {
        alCanal = alCambiar;
        return () => {
          alCanal = null;
        };
      },
    },
    emitirSos(aviso) {
      alSos?.(aviso);
    },
    cambiarCanal(estado) {
      alCanal?.(estado);
    },
    sosActivo() {
      return alSos !== null;
    },
  };
}

let memoria: ReturnType<typeof clienteMemoria>;
let alSesionVencida: jest.Mock;
let canal: ReturnType<typeof canalDeMentira>;
let puertos: PuertosCentroAlertas;

beforeEach(() => {
  memoria = clienteMemoria();
  memoria.usarSesion({ token: 'jwt-cuidador' });
  alSesionVencida = jest.fn();
  canal = canalDeMentira();
  puertos = { seniorId: SENIOR, sos: crearSos(memoria.cliente), realtime: canal.puerto, alSesionVencida };
});

async function asentar(): Promise<void> {
  await act(async () => {
    await new Promise(resuelto => setTimeout(() => resuelto(undefined), 0));
  });
}

async function montar() {
  const { result, unmount } = renderHook(() => useCentroAlertas(puertos));
  await asentar();
  return { result, unmount };
}

function lecturas(): number {
  return memoria.pedidos.filter(pedido => pedido.metodo === 'GET' && pedido.url === RUTA_LEER).length;
}

describe('useCentroAlertas · la lectura del montaje (S1)', () => {
  it('lee la alerta abierta del servidor y la muestra tal cual', async () => {
    memoria.responder(`GET ${RUTA_LEER}`, 200, { alert: ALERTA });

    const { result } = await montar();

    expect(result.current.estado).toEqual({ tipo: 'exito', alerta: ALERTA });
    // El canal se suscribió al montar: la pantalla escucha sin tocar nada.
    expect(canal.sosActivo()).toBe(true);
  });

  it('`{ alert: null }` es «sin emergencia»: éxito, no un error (RG-4)', async () => {
    memoria.responder(`GET ${RUTA_LEER}`, 200, { alert: null });

    const { result } = await montar();

    expect(result.current.estado).toEqual({ tipo: 'exito', alerta: null });
  });

  it('el `404 SENIOR_NOT_FOUND` uniforme es error con SU mensaje (S5, RG-2)', async () => {
    memoria.responder(`GET ${RUTA_LEER}`, 404, {
      error: { code: 'SENIOR_NOT_FOUND', message: 'No encontramos ese perfil.' },
    });

    const { result } = await montar();

    expect(result.current.estado).toEqual({ tipo: 'error', mensaje: 'No encontramos ese perfil.' });
  });

  it('un 401 avisa al navegador y la pantalla deja de mentir (S12)', async () => {
    memoria.responder(`GET ${RUTA_LEER}`, 401, {
      error: { code: 'UNAUTHORIZED', message: 'La sesión no es válida' },
    });

    const { result } = await montar();

    expect(result.current.estado).toEqual({ tipo: 'sesionVencida' });
    expect(alSesionVencida).toHaveBeenCalledTimes(1);
  });
});

describe('useCentroAlertas · el canal acelera (S2)', () => {
  it('un `activated` la muestra al instante, sin releer el HTTP', async () => {
    memoria.responder(`GET ${RUTA_LEER}`, 200, { alert: null });
    const { result } = await montar();

    act(() => {
      canal.emitirSos({ kind: 'activated', alert: ALERTA });
    });

    expect(result.current.estado).toEqual({ tipo: 'exito', alerta: ALERTA });
    expect(lecturas()).toBe(1);
  });

  it('un `attended` la deja de mostrar y lo avisa', async () => {
    memoria.responder(`GET ${RUTA_LEER}`, 200, { alert: ALERTA });
    const { result } = await montar();

    act(() => {
      canal.emitirSos({ kind: 'attended', alert: { ...ALERTA, status: 'ATTENDED', attendedBy: 'x', attendedAt: 'y' } });
    });

    expect(result.current.estado).toEqual({
      tipo: 'exito',
      alerta: null,
      aviso: 'alertaAtendida',
    });
  });

  it('al desmontar la suscripción queda dada de baja', async () => {
    memoria.responder(`GET ${RUTA_LEER}`, 200, { alert: null });
    const { unmount } = await montar();

    unmount();

    expect(canal.sosActivo()).toBe(false);
  });
});

describe('useCentroAlertas · el canal no es la única fuente (S3)', () => {
  it('un canal caído NO borra la alerta que ya leyó el HTTP', async () => {
    memoria.responder(`GET ${RUTA_LEER}`, 200, { alert: ALERTA });
    const { result } = await montar();

    act(() => {
      canal.cambiarCanal('sinCanal');
    });

    expect(result.current.estadoCanal).toBe('sinCanal');
    expect(result.current.estado).toEqual({ tipo: 'exito', alerta: ALERTA });
  });

  it('el estado del canal lo dice el puerto, y la pantalla puede mostrarlo', async () => {
    memoria.responder(`GET ${RUTA_LEER}`, 200, { alert: null });
    const { result } = await montar();

    act(() => {
      canal.cambiarCanal('reconectando');
    });

    expect(result.current.estadoCanal).toBe('reconectando');
  });
});

describe('useCentroAlertas · atender (S4)', () => {
  it('manda el POST sin cuerpo y muestra el sobre que llega: la alerta ya no está abierta', async () => {
    memoria.responder(`GET ${RUTA_LEER}`, 200, { alert: ALERTA });
    memoria.responder(`POST ${RUTA_ATENDER}`, 200, {
      alert: { ...ALERTA, status: 'ATTENDED', attendedBy: '507f...001', attendedAt: '2026-01-01T00:02:10.456Z' },
    });
    const { result } = await montar();

    await act(async () => {
      await result.current.atender();
    });

    expect(result.current.estado).toEqual({ tipo: 'exito', alerta: null, aviso: 'alertaAtendida' });
    const pedido = memoria.pedidos[memoria.pedidos.length - 1];
    expect(pedido?.metodo).toBe('POST');
    expect(pedido?.url).toBe(RUTA_ATENDER);
    expect(pedido?.cuerpo).toBeUndefined();
  });

  it('atender con `{ alert: null }` (ya la atendió otro): «sin emergencia», sin aviso inventado', async () => {
    memoria.responder(`GET ${RUTA_LEER}`, 200, { alert: ALERTA });
    memoria.responder(`POST ${RUTA_ATENDER}`, 200, { alert: null });
    const { result } = await montar();

    await act(async () => {
      await result.current.atender();
    });

    expect(result.current.estado).toEqual({ tipo: 'exito', alerta: null });
  });

  it('un 404 al atender es error con SU mensaje (S5)', async () => {
    memoria.responder(`GET ${RUTA_LEER}`, 200, { alert: ALERTA });
    memoria.responder(`POST ${RUTA_ATENDER}`, 404, {
      error: { code: 'SENIOR_NOT_FOUND', message: 'No encontramos ese perfil.' },
    });
    const { result } = await montar();

    await act(async () => {
      await result.current.atender();
    });

    expect(result.current.estado).toEqual({ tipo: 'error', mensaje: 'No encontramos ese perfil.' });
  });

  it('un 401 al atender avisa al navegador (S12)', async () => {
    memoria.responder(`GET ${RUTA_LEER}`, 200, { alert: ALERTA });
    memoria.responder(`POST ${RUTA_ATENDER}`, 401, {
      error: { code: 'UNAUTHORIZED', message: 'La sesión no es válida' },
    });
    const { result } = await montar();

    await act(async () => {
      await result.current.atender();
    });

    expect(result.current.estado).toEqual({ tipo: 'sesionVencida' });
    expect(alSesionVencida).toHaveBeenCalledTimes(1);
  });
});

describe('useCentroAlertas · releer a pedido', () => {
  it('recargar vuelve a pedirle la abierta al servidor (D3: el HTTP es el respaldo)', async () => {
    memoria.responder(`GET ${RUTA_LEER}`, 200, { alert: null });
    const { result } = await montar();

    await act(async () => {
      await result.current.recargar();
    });

    expect(lecturas()).toBe(2);
  });
});
