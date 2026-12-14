import { act, renderHook, waitFor } from '@testing-library/react-native';
import { ErrorDelContrato, ErrorSinConexion } from '../../../../compartido/http/errores';
import type { EstadoPermisoUbicacion, MedidorUbicacion, MedicionUbicacion } from '../../dominio/medicion';
import { INTERVALO_ENVIO_UBICACION_MS } from '../../dominio/envio';
import type { EstadoEnvio } from '../../dominio/envio';
import type { PuertoUbicacion } from '../../datos/repositorioUbicacion';
import { useEnvioUbicacion } from '../useEnvioUbicacion';

/**
 * P23 · T2 con el cronómetro EXPLÍCITO (S5): el programador es el `setTimeout`
 * del sistema bajo `jest.useFakeTimers` — el tiempo avanza cuando la prueba
 * decide, nunca esperando treinta minutos reales.
 */

const MEDICION: MedicionUbicacion = {
  lat: 4.711,
  lng: -74.0721,
  accuracy: 8,
  capturedAt: '2026-01-05T14:22:00.000Z',
};

interface EnvioPendiente {
  punto: MedicionUbicacion;
  resolver: () => void;
  rechazar: (error: unknown) => void;
}

interface PuertoDePrueba extends PuertoUbicacion {
  envios: EnvioPendiente[];
  consentimiento: { otorgar: jest.Mock; revocar: jest.Mock };
}

function puertoDePrueba(): PuertoDePrueba {
  const envios: EnvioPendiente[] = [];
  const consentimiento = { otorgar: jest.fn(), revocar: jest.fn() };
  const puerto: PuertoUbicacion = {
    otorgarConsentimiento: consentimiento.otorgar,
    revocarConsentimiento: consentimiento.revocar,
    enviarPunto: (_seniorId, punto) =>
      new Promise<void>((resolver, rechazar) => {
        envios.push({ punto, resolver, rechazar });
      }),
  };
  return Object.assign(puerto, { envios, consentimiento }) as PuertoDePrueba;
}

interface MedidorDePrueba extends MedidorUbicacion {
  permiso: EstadoPermisoUbicacion | Error;
  medicion: MedicionUbicacion | null | Error;
}

function medidorDePrueba(
  opciones: { permiso?: EstadoPermisoUbicacion | Error; medicion?: MedicionUbicacion | null | Error } = {},
): MedidorDePrueba {
  // El objeto se declara CON TIPO para que los cierres lean su estado vivo:
  // las pruebas mutan `permiso` / `medicion` y los dobles lo obedecen.
  const medidor: MedidorDePrueba = {
    permiso: opciones.permiso !== undefined ? opciones.permiso : 'concedido',
    medicion: opciones.medicion !== undefined ? opciones.medicion : MEDICION,
    consultarPermiso: jest.fn((): Promise<EstadoPermisoUbicacion> => {
      const permiso = medidor.permiso;
      return permiso instanceof Error ? Promise.reject(permiso) : Promise.resolve(permiso);
    }),
    pedirPermiso: jest.fn((): Promise<EstadoPermisoUbicacion> => {
      const permiso = medidor.permiso;
      return permiso instanceof Error ? Promise.reject(permiso) : Promise.resolve(permiso);
    }),
    medir: jest.fn((): Promise<MedicionUbicacion | null> => {
      const medicion = medidor.medicion;
      return medicion instanceof Error ? Promise.reject(medicion) : Promise.resolve(medicion);
    }),
  };
  return medidor;
}

/** Avanza el cronómetro falso y vacía las microtareas del ciclo asíncrono. */
async function avanzar(ms: number): Promise<void> {
  await act(async () => {
    jest.advanceTimersByTime(ms);
    for (let i = 0; i < 8; i += 1) {
      await Promise.resolve();
    }
  });
}

/** El envío en vuelo termina bien: el sobre del contrato llega. */
async function resolverUltimoEnvio(puerto: PuertoDePrueba): Promise<void> {
  await act(async () => {
    const envio = puerto.envios[puerto.envios.length - 1];
    if (envio !== undefined) {
      envio.resolver();
    }
    for (let i = 0; i < 8; i += 1) {
      await Promise.resolve();
    }
  });
}

function envioNumero(puerto: PuertoDePrueba, indice: number): EnvioPendiente {
  const envio = puerto.envios[indice];
  if (envio === undefined) {
    throw new Error(`no salió el envío ${indice}`);
  }
  return envio;
}

function armar(
  puerto: PuertoUbicacion,
  medidor: MedidorUbicacion,
  opciones: { consentimientoVigente?: boolean | null; alRevocar?: (error: ErrorDelContrato) => void } = {},
) {
  const rendered = renderHook(
    (props: { consentimientoVigente: boolean | null }) =>
      useEnvioUbicacion({
        puerto,
        medidor,
        seniorId: 'senior-1',
        consentimientoVigente: props.consentimientoVigente,
        alRevocar: opciones.alRevocar,
      }),
    { initialProps: { consentimientoVigente: opciones.consentimientoVigente ?? null } },
  );
  return rendered;
}

/** El arranque corre con un tick de tamaño 0 — igual que el SOS. */
async function arrancar(): Promise<void> {
  await avanzar(0);
}

function tipoDe(envio: { estado: EstadoEnvio }): string {
  return envio.estado.tipo;
}

beforeEach(() => {
  jest.useFakeTimers();
});

afterEach(() => {
  jest.useRealTimers();
});

describe('useEnvioUbicacion · el envío periódico (S4, S5)', () => {
  it('al arrancar mide y envía EL PUNTO que midió el teléfono, con su capturedAt (S4)', async () => {
    const puerto = puertoDePrueba();
    const medidor = medidorDePrueba();
    const { result } = armar(puerto, medidor);
    await arrancar();

    expect(puerto.envios).toHaveLength(1);
    expect(envioNumero(puerto, 0).punto).toEqual(MEDICION);
    await resolverUltimoEnvio(puerto);
    expect(tipoDe(result.current)).toBe('activo');
  });

  it('cada 30 minutos sale un punto NUEVO: rastrear es anexar (S5)', async () => {
    const puerto = puertoDePrueba();
    const medidor = medidorDePrueba();
    armar(puerto, medidor);
    await arrancar();
    await resolverUltimoEnvio(puerto);

    await avanzar(INTERVALO_ENVIO_UBICACION_MS - 1);
    expect(puerto.envios).toHaveLength(1);

    await avanzar(1);
    expect(puerto.envios).toHaveLength(2);
    await resolverUltimoEnvio(puerto);

    await avanzar(INTERVALO_ENVIO_UBICACION_MS);
    expect(puerto.envios).toHaveLength(3);
    await resolverUltimoEnvio(puerto);
  });

  it('sin medición no se envía punto ni inventado, y la cadencia sigue (S5)', async () => {
    const puerto = puertoDePrueba();
    const medidor = medidorDePrueba({ medicion: null });
    const { result } = armar(puerto, medidor);
    await arrancar();

    expect(medidor.medir).toHaveBeenCalledTimes(1);
    expect(puerto.envios).toHaveLength(0);
    expect(tipoDe(result.current)).toBe('sinMedicion');

    // La acción visible reintenta el ciclo AHORA, sin esperar el intervalo —
    // y ahora el teléfono sí mide.
    (medidor as MedidorDePrueba).medicion = MEDICION;
    await act(async () => {
      result.current.enviarAhora();
      for (let i = 0; i < 8; i += 1) {
        await Promise.resolve();
      }
    });
    expect(medidor.medir).toHaveBeenCalledTimes(2);
    expect(puerto.envios).toHaveLength(1);
    await resolverUltimoEnvio(puerto);
    expect(tipoDe(result.current)).toBe('activo');
  });

  it('un consultor que falla no finge permiso: sin medición y la cadencia sigue', async () => {
    const puerto = puertoDePrueba();
    const medidor = medidorDePrueba({ permiso: new Error('el sistema no respondió') });
    const { result } = armar(puerto, medidor);
    await arrancar();

    expect(tipoDe(result.current)).toBe('sinMedicion');
    expect(puerto.envios).toHaveLength(0);
  });
});

describe('useEnvioUbicacion · sin permiso del sistema (S5)', () => {
  it('no se mide ni se envía nada, y el estado lo dice', async () => {
    const puerto = puertoDePrueba();
    const medidor = medidorDePrueba({ permiso: 'noConcedido' });
    const { result } = armar(puerto, medidor);
    await arrancar();

    expect(medidor.medir).not.toHaveBeenCalled();
    expect(puerto.envios).toHaveLength(0);
    expect(tipoDe(result.current)).toBe('sinPermiso');
  });

  it('habilitar pide el permiso y, concedido, el envío arranca en el acto', async () => {
    const puerto = puertoDePrueba();
    const medidor = medidorDePrueba({ permiso: 'noConcedido' });
    const { result } = armar(puerto, medidor);
    await arrancar();
    expect(tipoDe(result.current)).toBe('sinPermiso');

    (medidor as MedidorDePrueba).permiso = 'concedido';
    await act(async () => {
      result.current.habilitarPermiso();
      for (let i = 0; i < 8; i += 1) {
        await Promise.resolve();
      }
    });

    expect(medidor.pedirPermiso).toHaveBeenCalledTimes(1);
    expect(puerto.envios).toHaveLength(1);
    await resolverUltimoEnvio(puerto);
    expect(tipoDe(result.current)).toBe('activo');
  });

  it('habilitar denegado se queda sin medición y sin envío', async () => {
    const puerto = puertoDePrueba();
    const medidor = medidorDePrueba({ permiso: 'noConcedido' });
    const { result } = armar(puerto, medidor);
    await arrancar();

    await act(async () => {
      result.current.habilitarPermiso();
      for (let i = 0; i < 8; i += 1) {
        await Promise.resolve();
      }
    });

    expect(medidor.medir).not.toHaveBeenCalled();
    expect(puerto.envios).toHaveLength(0);
    expect(tipoDe(result.current)).toBe('sinPermiso');
  });
});

describe('useEnvioUbicacion · el consentimiento manda (S3)', () => {
  it('el 403 LOCATION_CONSENT_REQUIRED APAGA el envío: dice que el permiso se fue y no agenda más', async () => {
    const puerto = puertoDePrueba();
    const medidor = medidorDePrueba();
    const { result } = armar(puerto, medidor);
    await arrancar();

    await act(async () => {
      envioNumero(puerto, 0).rechazar(
        new ErrorDelContrato(403, {
          error: {
            code: 'LOCATION_CONSENT_REQUIRED',
            message: 'El perfil no tiene un consentimiento vigente',
          },
        }),
      );
      for (let i = 0; i < 8; i += 1) {
        await Promise.resolve();
      }
    });

    expect(tipoDe(result.current)).toBe('sinConsentimiento');
    await waitFor(() => {
      expect(result.current.estado).toEqual(
        expect.objectContaining({ tipo: 'sinConsentimiento' }),
      );
    });
    expect(result.current.estado).toEqual({
      tipo: 'sinConsentimiento',
      frase: 'El perfil no tiene un consentimiento vigente',
    });

    // S3: el servidor cerró el grifo — el teléfono DEJA de enviar puntos.
    await avanzar(INTERVALO_ENVIO_UBICACION_MS);
    await avanzar(INTERVALO_ENVIO_UBICACION_MS);
    expect(puerto.envios).toHaveLength(1);
  });

  it('la falla puntual de red NO apaga la cadencia (S5)', async () => {
    const puerto = puertoDePrueba();
    const medidor = medidorDePrueba();
    const { result } = armar(puerto, medidor);
    await arrancar();

    await act(async () => {
      envioNumero(puerto, 0).rechazar(new ErrorSinConexion());
      for (let i = 0; i < 8; i += 1) {
        await Promise.resolve();
      }
    });

    expect(result.current.estado).toEqual({ tipo: 'falla', frase: 'sin conexión' });

    await avanzar(INTERVALO_ENVIO_UBICACION_MS);
    expect(puerto.envios).toHaveLength(2);
  });

  it('consentimientoVigente true REANUDA el envío parado por el 403', async () => {
    const puerto = puertoDePrueba();
    const medidor = medidorDePrueba();
    const rendered = armar(puerto, medidor, { consentimientoVigente: null });
    await arrancar();

    await act(async () => {
      envioNumero(puerto, 0).rechazar(
        new ErrorDelContrato(403, {
          error: { code: 'LOCATION_CONSENT_REQUIRED', message: 'sin consentimiento' },
        }),
      );
      for (let i = 0; i < 8; i += 1) {
        await Promise.resolve();
      }
    });
    expect(tipoDe(rendered.result.current)).toBe('sinConsentimiento');

    // La pantalla otorgó: el par del sobre llegó vigente.
    rendered.rerender({ consentimientoVigente: true });
    await act(async () => {
      for (let i = 0; i < 8; i += 1) {
        await Promise.resolve();
      }
    });
    expect(puerto.envios).toHaveLength(2);
    await resolverUltimoEnvio(puerto);

    expect(tipoDe(rendered.result.current)).toBe('activo');
  });

  it('consentimientoVigente false CORTA el envío en el mismo acto (S3)', async () => {
    const puerto = puertoDePrueba();
    const medidor = medidorDePrueba();
    const rendered = armar(puerto, medidor, { consentimientoVigente: null });
    await arrancar();
    await resolverUltimoEnvio(puerto);
    expect(tipoDe(rendered.result.current)).toBe('activo');

    // La pantalla revocó: el DELETE del sobre llegó con revokedAt fijado.
    rendered.rerender({ consentimientoVigente: false });
    await act(async () => {
      for (let i = 0; i < 8; i += 1) {
        await Promise.resolve();
      }
    });

    expect(rendered.result.current.estado).toEqual({ tipo: 'sinConsentimiento', frase: null });

    await avanzar(INTERVALO_ENVIO_UBICACION_MS);
    await avanzar(INTERVALO_ENVIO_UBICACION_MS);
    expect(puerto.envios).toHaveLength(1);
  });

  it('un ciclo en vuelo no dibuja su éxito después del corte (S3)', async () => {
    const puerto = puertoDePrueba();
    const medidor = medidorDePrueba();
    const rendered = armar(puerto, medidor, { consentimientoVigente: null });
    await arrancar();
    await resolverUltimoEnvio(puerto);
    expect(tipoDe(rendered.result.current)).toBe('activo');

    // Otro ciclo arrancó por el intervalo y sigue en vuelo cuando llega la revocación.
    await avanzar(INTERVALO_ENVIO_UBICACION_MS);
    expect(puerto.envios).toHaveLength(2);

    rendered.rerender({ consentimientoVigente: false });
    await act(async () => {
      for (let i = 0; i < 8; i += 1) {
        await Promise.resolve();
      }
      envioNumero(puerto, 1).resolver();
      for (let i = 0; i < 8; i += 1) {
        await Promise.resolve();
      }
    });

    expect(rendered.result.current.estado).toEqual({ tipo: 'sinConsentimiento', frase: null });

    await avanzar(INTERVALO_ENVIO_UBICACION_MS);
    expect(puerto.envios).toHaveLength(2);
  });

  it('un 401 de vínculo muerto noticia al navegador y se queda callado', async () => {
    const puerto = puertoDePrueba();
    const medidor = medidorDePrueba();
    const alRevocar = jest.fn();
    armar(puerto, medidor, { alRevocar });
    await arrancar();

    await act(async () => {
      envioNumero(puerto, 0).rechazar(
        new ErrorDelContrato(401, {
          error: { code: 'UNAUTHORIZED', message: 'La sesión no es válida' },
        }),
      );
      for (let i = 0; i < 8; i += 1) {
        await Promise.resolve();
      }
    });

    expect(alRevocar).toHaveBeenCalledTimes(1);

    await avanzar(INTERVALO_ENVIO_UBICACION_MS);
    expect(puerto.envios).toHaveLength(1);
  });
});

describe('useEnvioUbicacion · S8: nada de la ubicación se guarda ni se loguea', () => {
  it('las coordenadas que viajan no aparecen en ningún log', async () => {
    const espias = [
      jest.spyOn(console, 'log').mockImplementation(() => undefined),
      jest.spyOn(console, 'info').mockImplementation(() => undefined),
      jest.spyOn(console, 'warn').mockImplementation(() => undefined),
      jest.spyOn(console, 'error').mockImplementation(() => undefined),
    ];
    try {
      const puerto = puertoDePrueba();
      const medidor = medidorDePrueba();
      armar(puerto, medidor);
      await arrancar();
      await avanzar(INTERVALO_ENVIO_UBICACION_MS);

      const todoElLog = espias
        .flatMap(espia => espia.mock.calls)
        .map(argumentos => argumentos.map(String).join(' '))
        .join('\n');
      expect(todoElLog).not.toContain('4.711');
      expect(todoElLog).not.toContain('-74.0721');
    } finally {
      for (const espia of espias) {
        espia.mockRestore();
      }
    }
  });
});
