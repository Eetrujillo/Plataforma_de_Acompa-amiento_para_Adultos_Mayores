import { act, renderHook } from '@testing-library/react-native';
import type {
  AvisoDispositivo,
  EstadoCanal,
  PuertoRealtime,
} from '../../../../compartido/realtime/puertoRealtime';
import { useAvisoDesconexion } from '../useAvisoDesconexion';

/**
 * El gancho del aviso de desconexión (P24 · T1, HU-028): el servidor DECIDE
 * la desconexión y el cliente sólo la muestra (S1). El gancho guarda los
 * avisos no descartados, descarta por perfil sin persistir nada (S3, L2) y
 * expone el estado del canal para que la pantalla lo diga (S4). No lee, no
 * escribe ni guarda credenciales (S5): el socket ya está autenticado.
 */

const ROSA = '507f1f77bcf86cd799439011';
const PEDRO = '507f1f77bcf86cd799439012';
const DESCONOCIDO = '999f1f77bcf86cd799439099';

function canalDeMentira(): {
  puerto: PuertoRealtime;
  emitirDispositivo(aviso: AvisoDispositivo): void;
  cambiarCanal(estado: EstadoCanal): void;
  dispositivoActivo(): boolean;
} {
  let alDispositivo: ((aviso: AvisoDispositivo) => void) | null = null;
  let alCanal: ((estado: EstadoCanal) => void) | null = null;
  return {
    puerto: {
      suscribirAlSos() {
        return () => {};
      },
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
    dispositivoActivo() {
      return alDispositivo !== null;
    },
  };
}

let canal: ReturnType<typeof canalDeMentira>;

beforeEach(() => {
  canal = canalDeMentira();
});

describe('useAvisoDesconexion · la suscripción (S1)', () => {
  it('se suscribe al montar y muestra el aviso del evento tal cual llegó', () => {
    const { result } = renderHook(() => useAvisoDesconexion(canal.puerto));

    expect(canal.dispositivoActivo()).toBe(true);

    act(() => {
      canal.emitirDispositivo({ seniorId: ROSA, lastSeenAt: '2026-03-14T13:00:00.000Z' });
    });

    expect(result.current.avisos).toEqual([
      { seniorId: ROSA, lastSeenAt: '2026-03-14T13:00:00.000Z' },
    ]);
  });

  it('al desmontar la suscripción queda dada de baja', () => {
    const { unmount } = renderHook(() => useAvisoDesconexion(canal.puerto));

    unmount();

    expect(canal.dispositivoActivo()).toBe(false);
  });

  it('un evento nuevo del MISMO perfil pendiente no duplica: queda el último', () => {
    const { result } = renderHook(() => useAvisoDesconexion(canal.puerto));

    act(() => {
      canal.emitirDispositivo({ seniorId: ROSA, lastSeenAt: '2026-03-14T13:00:00.000Z' });
      canal.emitirDispositivo({ seniorId: ROSA, lastSeenAt: '2026-03-14T14:00:00.000Z' });
    });

    expect(result.current.avisos).toEqual([
      { seniorId: ROSA, lastSeenAt: '2026-03-14T14:00:00.000Z' },
    ]);
  });

  it('dos perfiles distintos: dos avisos, uno por perfil', () => {
    const { result } = renderHook(() => useAvisoDesconexion(canal.puerto));

    act(() => {
      canal.emitirDispositivo({ seniorId: ROSA, lastSeenAt: '2026-03-14T13:00:00.000Z' });
      canal.emitirDispositivo({ seniorId: PEDRO, lastSeenAt: '2026-03-14T15:00:00.000Z' });
    });

    expect(result.current.avisos).toEqual([
      { seniorId: ROSA, lastSeenAt: '2026-03-14T13:00:00.000Z' },
      { seniorId: PEDRO, lastSeenAt: '2026-03-14T15:00:00.000Z' },
    ]);
  });

  it('un perfil que la lista no conoce no tumba el gancho: el aviso queda con SU id intacto', () => {
    const { result } = renderHook(() => useAvisoDesconexion(canal.puerto));

    act(() => {
      canal.emitirDispositivo({ seniorId: DESCONOCIDO, lastSeenAt: '2026-03-14T13:00:00.000Z' });
    });

    expect(result.current.avisos).toEqual([
      { seniorId: DESCONOCIDO, lastSeenAt: '2026-03-14T13:00:00.000Z' },
    ]);
  });
});

describe('useAvisoDesconexion · el descarte (S3)', () => {
  it('descartar lo quita de la vista', () => {
    const { result } = renderHook(() => useAvisoDesconexion(canal.puerto));
    act(() => {
      canal.emitirDispositivo({ seniorId: ROSA, lastSeenAt: '2026-03-14T13:00:00.000Z' });
    });

    act(() => {
      result.current.descartar(ROSA);
    });

    expect(result.current.avisos).toEqual([]);
  });

  it('un evento NUEVO del mismo perfil lo vuelve a mostrar después de descartarlo', () => {
    const { result } = renderHook(() => useAvisoDesconexion(canal.puerto));
    act(() => {
      canal.emitirDispositivo({ seniorId: ROSA, lastSeenAt: '2026-03-14T13:00:00.000Z' });
    });
    act(() => {
      result.current.descartar(ROSA);
    });

    act(() => {
      canal.emitirDispositivo({ seniorId: ROSA, lastSeenAt: '2026-03-14T16:00:00.000Z' });
    });

    expect(result.current.avisos).toEqual([
      { seniorId: ROSA, lastSeenAt: '2026-03-14T16:00:00.000Z' },
    ]);
  });

  it('descartar a uno no toca el aviso del otro perfil', () => {
    const { result } = renderHook(() => useAvisoDesconexion(canal.puerto));
    act(() => {
      canal.emitirDispositivo({ seniorId: ROSA, lastSeenAt: '2026-03-14T13:00:00.000Z' });
      canal.emitirDispositivo({ seniorId: PEDRO, lastSeenAt: '2026-03-14T15:00:00.000Z' });
    });

    act(() => {
      result.current.descartar(ROSA);
    });

    expect(result.current.avisos).toEqual([
      { seniorId: PEDRO, lastSeenAt: '2026-03-14T15:00:00.000Z' },
    ]);
  });
});

describe('useAvisoDesconexion · el estado del canal (S4)', () => {
  it('lo que el puerto dice del canal es lo que el gancho expone', () => {
    const { result } = renderHook(() => useAvisoDesconexion(canal.puerto));

    act(() => {
      canal.cambiarCanal('sinCanal');
    });

    expect(result.current.estadoCanal).toBe('sinCanal');
  });

  it('un canal caído NO borra los avisos que ya llegaron', () => {
    const { result } = renderHook(() => useAvisoDesconexion(canal.puerto));
    act(() => {
      canal.emitirDispositivo({ seniorId: ROSA, lastSeenAt: '2026-03-14T13:00:00.000Z' });
    });

    act(() => {
      canal.cambiarCanal('sinCanal');
    });

    expect(result.current.estadoCanal).toBe('sinCanal');
    expect(result.current.avisos).toHaveLength(1);
  });
});
