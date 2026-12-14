import { act, renderHook, waitFor } from '@testing-library/react-native';
import { crearAlmacenEnMemoria, CLAVES } from '../../../../compartido/almacen/almacen';
import type {
  AvisoDispositivo,
  AvisoSos,
  PuertoRealtime,
} from '../../../../compartido/realtime/puertoRealtime';
import { crearNotificadorGuardiaEnMemoria } from '../../datos/puertoNotificadorGuardia';
import { useGuardia, type PuertosGuardia } from '../useGuardia';

/**
 * El gancho del modo guardia (T3 · S5): el interruptor vive en el centro
 * de alertas, el estado se PERSISTE en el almacén (S4), y mientras está
 * activa el gancho se suscribe al canal realtime y muestra con el
 * adaptador lo que el dominio decide notificar (S3).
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
  alert: { ...SOS_ACTIVADO.alert, status: 'ATTENDED', attendedBy: 'x', attendedAt: 'y' },
};

const DESCONEXION: AvisoDispositivo = {
  seniorId: '507f1f77bcf86cd799439011',
  lastSeenAt: '2026-03-14T12:30:00.000Z',
};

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

interface Banco {
  canal: ReturnType<typeof canalDeMentira>;
  almacen: ReturnType<typeof crearAlmacenEnMemoria>;
  notificador: ReturnType<typeof crearNotificadorGuardiaEnMemoria>;
  puertos: PuertosGuardia;
}

function banco(activaPersistida: boolean = false): Banco {
  const almacen = crearAlmacenEnMemoria({
    ...(activaPersistida ? { [CLAVES.guardiaActiva]: 'true' } : {}),
  });
  const notificador = crearNotificadorGuardiaEnMemoria();
  const canal = canalDeMentira();
  return {
    almacen,
    notificador,
    canal,
    puertos: { realtime: canal.puerto, almacen, notificador },
  };
}

async function asentar(): Promise<void> {
  await act(async () => {
    await new Promise(resuelto => setTimeout(() => resuelto(undefined), 0));
  });
}

describe('useGuardia · el estado persistido (S4)', () => {
  it('sin nada persistido, la guardia arranca apagada', async () => {
    const bancoActual = banco();
    const { result } = renderHook(() => useGuardia(bancoActual.puertos));

    expect(result.current.activa).toBe(false);
    await asentar();
    expect(bancoActual.canal.suscritos()).toEqual({ sos: 0, dispositivo: 0 });
  });

  it('si quedó activa de la última sesión, se REANUDA: suscripción y notificación fija', async () => {
    const bancoActual = banco(true);
    const { result } = renderHook(() => useGuardia(bancoActual.puertos));

    await asentar();

    expect(result.current.activa).toBe(true);
    expect(bancoActual.canal.suscritos()).toEqual({ sos: 1, dispositivo: 1 });
    expect(bancoActual.notificador.iniciada()).toBe(1);
  });

  it('desmontar el panel NO apaga la guardia: sólo deja la suscripción del gancho', async () => {
    const bancoActual = banco(true);
    const { unmount } = renderHook(() => useGuardia(bancoActual.puertos));

    await asentar();
    unmount();

    expect(bancoActual.canal.suscritos()).toEqual({ sos: 0, dispositivo: 0 });
    expect(bancoActual.almacen.leer(CLAVES.guardiaActiva)).toBe('true');
    expect(bancoActual.notificador.detenida()).toBe(0);
  });
});

describe('useGuardia · alternar (S5)', () => {
  it('activar: persiste, arranca el servicio y se suscribe', async () => {
    const bancoActual = banco();
    const { result } = renderHook(() => useGuardia(bancoActual.puertos));

    await act(async () => {
      await result.current.alternar();
    });

    expect(result.current.activa).toBe(true);
    expect(bancoActual.almacen.leer(CLAVES.guardiaActiva)).toBe('true');
    expect(bancoActual.notificador.iniciada()).toBe(1);
    expect(bancoActual.canal.suscritos()).toEqual({ sos: 1, dispositivo: 1 });
  });

  it('desactivar: persiste, detiene el servicio y deja la suscripción dada de baja', async () => {
    const bancoActual = banco(true);
    const { result } = renderHook(() => useGuardia(bancoActual.puertos));
    await asentar();

    await act(async () => {
      await result.current.alternar();
    });

    expect(result.current.activa).toBe(false);
    expect(bancoActual.almacen.leer(CLAVES.guardiaActiva)).toBe('false');
    expect(bancoActual.notificador.detenida()).toBe(1);
    expect(bancoActual.canal.suscritos()).toEqual({ sos: 0, dispositivo: 0 });
  });
});

describe('useGuardia · avisos mientras está activa (S3)', () => {
  it('un `activated` llega al adaptador con el texto del dominio', async () => {
    const bancoActual = banco(true);
    const { result } = renderHook(() => useGuardia(bancoActual.puertos));
    await asentar();

    act(() => {
      bancoActual.canal.emitirSos(SOS_ACTIVADO);
    });

    expect(result.current.activa).toBe(true);
    expect(bancoActual.notificador.alertas()).toHaveLength(1);
    expect(bancoActual.notificador.alertas()[0]?.titulo).toBe('Emergencia SOS');
    expect(bancoActual.notificador.alertas()[0]?.cuerpo).toBe(
      'Tu adulto mayor activó el botón de emergencia. Ábrela para ver la ubicación y atenderla.',
    );
    expect(bancoActual.notificador.alertas()[0]?.identidad).toBe(
      `sos:${SOS_ACTIVADO.alert.id}`,
    );
  });

  it('un `attended` NO se notifica', async () => {
    const bancoActual = banco(true);
    renderHook(() => useGuardia(bancoActual.puertos));
    await asentar();

    act(() => {
      bancoActual.canal.emitirSos(SOS_ATENDIDO);
    });

    expect(bancoActual.notificador.alertas()).toHaveLength(0);
  });

  it('una desconexión del teléfono sí se notifica', async () => {
    const bancoActual = banco(true);
    renderHook(() => useGuardia(bancoActual.puertos));
    await asentar();

    act(() => {
      bancoActual.canal.emitirDispositivo(DESCONEXION);
    });

    expect(bancoActual.notificador.alertas()).toHaveLength(1);
    expect(bancoActual.notificador.alertas()[0]?.titulo).toBe('Teléfono sin reportar');
  });

  it('apagada, los avisos del canal no producen notificaciones', async () => {
    const bancoActual = banco();
    renderHook(() => useGuardia(bancoActual.puertos));
    await asentar();

    act(() => {
      bancoActual.canal.emitirSos(SOS_ACTIVADO);
    });

    expect(bancoActual.notificador.alertas()).toHaveLength(0);
  });
});

describe('useGuardia · el gancho vive dentro del panel (habilitado)', () => {
  it('sin el panel delante, la guardia persistida NO reanuda la suscripción', async () => {
    const bancoActual = banco(true);
    const { result } = renderHook(() => useGuardia(bancoActual.puertos, false));

    await asentar();

    expect(result.current.activa).toBe(true);
    expect(bancoActual.canal.suscritos()).toEqual({ sos: 0, dispositivo: 0 });
    expect(bancoActual.notificador.iniciada()).toBe(0);
  });

  it('al entrar al panel (habilitado pasa a true) la guardia persistida se reanuda', async () => {
    const bancoActual = banco(true);
    const { result, rerender } = renderHook(
      (props: { habilitado: boolean }) => useGuardia(bancoActual.puertos, props.habilitado),
      { initialProps: { habilitado: false } },
    );

    await asentar();
    expect(bancoActual.canal.suscritos()).toEqual({ sos: 0, dispositivo: 0 });

    await act(async () => {
      await rerender({ habilitado: true });
    });
    await waitFor(() => expect(bancoActual.notificador.iniciada()).toBe(1));
    expect(bancoActual.canal.suscritos()).toEqual({ sos: 1, dispositivo: 1 });
    expect(result.current.activa).toBe(true);
  });

  it('al salir del panel la suscripción del gancho queda dada de baja, sin apagar el servicio', async () => {
    const bancoActual = banco(true);
    const { rerender } = renderHook(
      (props: { habilitado: boolean }) => useGuardia(bancoActual.puertos, props.habilitado),
      { initialProps: { habilitado: true } },
    );

    await asentar();
    await act(async () => {
      await rerender({ habilitado: false });
    });

    expect(bancoActual.canal.suscritos()).toEqual({ sos: 0, dispositivo: 0 });
    expect(bancoActual.notificador.detenida()).toBe(0);
  });
});

describe('useGuardia · el permiso de notificaciones (S6)', () => {
  it('si el sistema niega el permiso, la guardia NO se enciende y se dice', async () => {
    const bancoActual = banco();
    bancoActual.notificador.concederPermiso(false);
    const { result } = renderHook(() => useGuardia(bancoActual.puertos));

    await act(async () => {
      await result.current.alternar();
    });
    await asentar();

    expect(bancoActual.notificador.permisosPedidos()).toBe(1);
    expect(result.current.activa).toBe(false);
    expect(result.current.permisoDenegado).toBe(true);
    expect(bancoActual.almacen.leer(CLAVES.guardiaActiva)).toBeNull();
    expect(bancoActual.notificador.iniciada()).toBe(0);
    expect(bancoActual.canal.suscritos()).toEqual({ sos: 0, dispositivo: 0 });
  });

  it('si el permiso se concede, la guardia enciende sin marcar el aviso', async () => {
    const bancoActual = banco();
    const { result } = renderHook(() => useGuardia(bancoActual.puertos));

    await act(async () => {
      await result.current.alternar();
    });
    await asentar();

    expect(result.current.activa).toBe(true);
    expect(result.current.permisoDenegado).toBe(false);
    expect(bancoActual.almacen.leer(CLAVES.guardiaActiva)).toBe('true');
  });
});
