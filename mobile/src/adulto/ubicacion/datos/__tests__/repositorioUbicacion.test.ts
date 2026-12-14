import type { AxiosInstance } from 'axios';
import { crearRepositorioUbicacion, type PuertoUbicacion } from '../repositorioUbicacion';

/**
 * Doble del AxiosInstance para las tres rutas de HU-027
 * (`docs/location-api.md`): graba método, ruta, número de argumentos y
 * cuerpo. El número de argumentos importa (S1): el POST del consentimiento
 * viaja SIN cuerpo — un argumento extra ya sería un campo.
 */
interface Llamada {
  metodo: string;
  ruta: string;
  argumentos: number;
  cuerpo: unknown;
}

function clienteDePrueba(data: unknown): { cliente: AxiosInstance; llamadas: Llamada[] } {
  const llamadas: Llamada[] = [];
  const cliente = {
    post: async (ruta: string, ...resto: unknown[]) => {
      llamadas.push({ metodo: 'post', ruta, argumentos: 1 + resto.length, cuerpo: resto[0] });
      return { data };
    },
    delete: async (ruta: string, ...resto: unknown[]) => {
      llamadas.push({ metodo: 'delete', ruta, argumentos: 1 + resto.length, cuerpo: resto[0] });
      return { data };
    },
  } as unknown as AxiosInstance;
  return { cliente, llamadas };
}

function primera(llamadas: Llamada[]): Llamada {
  const llamada = llamadas[0];
  if (llamada === undefined) {
    throw new Error('ninguna llamada salió por el doble');
  }
  return llamada;
}

const RUTA_CONSENTIMIENTO = '/api/seniors/senior-1/location-consent';
const RUTA_PUNTO = '/api/seniors/senior-1/location';

describe('repositorioUbicacion · el consentimiento (S1)', () => {
  it('otorgar manda la ruta SIN cuerpo — la ruta no define ni un campo', async () => {
    const sobre = {
      locationConsent: { grantedAt: '2026-01-05T14:22:00.000Z', revokedAt: null },
    };
    const { cliente, llamadas } = clienteDePrueba(sobre);
    const puerto = crearRepositorioUbicacion(cliente);

    const consentimiento = await puerto.otorgarConsentimiento('senior-1');

    expect(llamadas).toHaveLength(1);
    const llamada = primera(llamadas);
    expect(llamada.metodo).toBe('post');
    expect(llamada.ruta).toBe(RUTA_CONSENTIMIENTO);
    // Un argumento de cuerpo, incluso `{}`, ya sería un campo de más: la
    // ruta del contrato no define NI UNO (S1).
    expect(llamada.argumentos).toBe(1);
    expect(consentimiento).toEqual({ grantedAt: '2026-01-05T14:22:00.000Z', revokedAt: null });
  });

  it('revocar pide el DELETE de la misma ruta y muestra el sobre con revokedAt', async () => {
    const sobre = {
      locationConsent: {
        grantedAt: '2026-01-05T14:22:00.000Z',
        revokedAt: '2026-02-10T09:31:11.000Z',
      },
    };
    const { cliente, llamadas } = clienteDePrueba(sobre);
    const puerto = crearRepositorioUbicacion(cliente);

    const consentimiento = await puerto.revocarConsentimiento('senior-1');

    expect(llamadas).toHaveLength(1);
    const llamada = primera(llamadas);
    expect(llamada.metodo).toBe('delete');
    expect(llamada.ruta).toBe(RUTA_CONSENTIMIENTO);
    expect(consentimiento).toEqual(sobre.locationConsent);
  });

  it('un sobre fuera de contrato se rechaza, no se inventa un par', async () => {
    const roto = { otra: 'cosa' };
    const { cliente } = clienteDePrueba(roto);
    const puerto = crearRepositorioUbicacion(cliente);

    await expect(puerto.otorgarConsentimiento('senior-1')).rejects.toThrow();
  });

  it('un par con un instante que no es texto ni null se rechaza', async () => {
    const sobre = { locationConsent: { grantedAt: 42, revokedAt: null } };
    const { cliente } = clienteDePrueba(sobre);
    const puerto = crearRepositorioUbicacion(cliente);

    await expect(puerto.otorgarConsentimiento('senior-1')).rejects.toThrow();
  });

  it('un cuerpo que no es objeto se rechaza', async () => {
    const { cliente } = clienteDePrueba(null);
    const puerto = crearRepositorioUbicacion(cliente);

    await expect(puerto.revocarConsentimiento('senior-1')).rejects.toThrow();
  });
});

describe('repositorioUbicacion · el punto de seguimiento (S4)', () => {
  it('el cuerpo ES el punto: { lat, lng, capturedAt } y nada más', async () => {
    const { cliente, llamadas } = clienteDePrueba({});
    const puerto = crearRepositorioUbicacion(cliente);

    await puerto.enviarPunto('senior-1', {
      lat: 4.711,
      lng: -74.0721,
      capturedAt: '2025-12-31T23:59:00.000Z',
    });

    expect(llamadas).toHaveLength(1);
    const llamada = primera(llamadas);
    expect(llamada.metodo).toBe('post');
    expect(llamada.ruta).toBe(RUTA_PUNTO);
    // Un campo de más — id, seniorId, reportedAt — sería `400 INVALID_BODY`:
    // el cuerpo se arma campo por campo, exactamente el del contrato.
    const cuerpo = llamada.cuerpo as Record<string, unknown>;
    expect(cuerpo).toEqual({
      lat: 4.711,
      lng: -74.0721,
      capturedAt: '2025-12-31T23:59:00.000Z',
    });
    expect(Object.keys(cuerpo)).toHaveLength(3);
  });

  it('accuracy viaja SÓLO cuando la medición la trae (S4)', async () => {
    const { cliente, llamadas } = clienteDePrueba({});
    const puerto = crearRepositorioUbicacion(cliente);

    await puerto.enviarPunto('senior-1', {
      lat: 4.711,
      lng: -74.0721,
      accuracy: 8,
      capturedAt: '2025-12-31T23:59:00.000Z',
    });

    const cuerpo = primera(llamadas).cuerpo as Record<string, unknown>;
    expect(cuerpo.accuracy).toBe(8);
    expect(Object.keys(cuerpo)).toHaveLength(4);
  });

  it('sin accuracy la clave no existe en el cuerpo, ni siquiera con undefined suelto', async () => {
    const { cliente, llamadas } = clienteDePrueba({});
    const puerto = crearRepositorioUbicacion(cliente);

    // Una medición puede llegar con la clave puesta a `undefined` (un spread
    // de JS): el tipo no la permite, pero el adaptador la defiende igual.
    const punto = { lat: 4.711, lng: -74.0721, capturedAt: '2025-12-31T23:59:00.000Z' };
    const conClaveSuelta = { ...punto, accuracy: undefined } as unknown as Parameters<
      PuertoUbicacion['enviarPunto']
    >[1];
    await puerto.enviarPunto('senior-1', conClaveSuelta);

    const cuerpo = primera(llamadas).cuerpo as Record<string, unknown>;
    expect('accuracy' in cuerpo).toBe(false);
  });
});
