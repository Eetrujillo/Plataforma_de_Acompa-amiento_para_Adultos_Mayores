import type { AxiosInstance } from 'axios';
import { SobreFueraDeContrato } from '../../dominio/alerta';
import { crearRepositorioSos } from '../repositorioSos';

const ACTIVADA = '2026-01-01T00:00:00.000Z';

function alertaDelServidor(activada: string = ACTIVADA) {
  return {
    id: '6710f2a41b2c3d4e5f607182',
    seniorId: 'senior-1',
    status: 'ACTIVE',
    activatedAt: activada,
    reportedAt: '2026-01-01T00:00:00.123Z',
  };
}

interface PedidosPost {
  url: string | undefined;
  cuerpos: unknown[];
}

/**
 * Doble de AxiosInstance para el sub-recurso del SOS: graba los cuerpos y
 * responde con la forma que axios le da al repositorio —el sobre dentro de
 * `data`. `201` y `200` llegan igual por esta puerta (S7).
 */
function clienteConPost(sobre: () => unknown): {
  cliente: AxiosInstance;
  pedidos: PedidosPost;
} {
  const pedidos: PedidosPost = { url: undefined, cuerpos: [] };
  const cliente = {
    post: async (url: string, cuerpo?: unknown) => {
      pedidos.url = url;
      pedidos.cuerpos.push(cuerpo);
      return { data: sobre() };
    },
  } as unknown as AxiosInstance;
  return { cliente, pedidos };
}

describe('repositorioSos · el cuerpo del POST (S6)', () => {
  it('el cuerpo es { activatedAt } y nada más: ni status, ni reportedAt, ni location', async () => {
    const { cliente, pedidos } = clienteConPost(() => ({ alert: alertaDelServidor() }));
    const sos = crearRepositorioSos(cliente, 'senior-1');

    const recibida = await sos.activar(ACTIVADA);

    expect(pedidos.url).toBe('/api/seniors/senior-1/sos');
    expect(pedidos.cuerpos[0]).toEqual({ activatedAt: ACTIVADA });
    expect(recibida).toEqual(alertaDelServidor());
  });

  it('sin instante el cuerpo es vacío {}, no null y no otro campo', async () => {
    const { cliente, pedidos } = clienteConPost(() => ({ alert: alertaDelServidor() }));
    const sos = crearRepositorioSos(cliente, 'senior-1');

    await sos.activar();

    expect(pedidos.cuerpos[0]).toEqual({});
  });
});

describe('repositorioSos · el sobre `{ alert }` de las dos respuestas (S7, S9)', () => {
  it('201 y 200 llevan el mismo sobre: los dos activan con la misma forma', async () => {
    // El adaptador no distingue status: la puerta es la misma para el 201
    // nuevo y el 200 de reenvío.
    const { cliente } = clienteConPost(() => ({ alert: alertaDelServidor() }));
    const sos = crearRepositorioSos(cliente, 'senior-1');

    const primera = await sos.activar(ACTIVADA);
    const segunda = await sos.activar();

    expect(primera).toEqual(segunda);
    expect(primera?.status).toBe('ACTIVE');
  });

  it('la lectura con `alert: null` es «sin emergencia activa», no un error (S9)', async () => {
    const cliente = {
      get: async () => ({ data: { alert: null } }),
    } as unknown as AxiosInstance;
    const sos = crearRepositorioSos(cliente, 'senior-1');

    await expect(sos.leerAlerta()).resolves.toBeNull();
  });

  it('la lectura con alerta devuelve la alerta completa (S9)', async () => {
    const cliente = {
      get: async () => ({ data: { alert: alertaDelServidor() } }),
    } as unknown as AxiosInstance;
    const sos = crearRepositorioSos(cliente, 'senior-1');

    await expect(sos.leerAlerta()).resolves.toEqual(alertaDelServidor());
  });

  it('una respuesta que no es del contrato se rechaza, no se inventa (S12)', async () => {
    const cliente = {
      get: async () => ({ data: { otra: 'cosa' } }),
    } as unknown as AxiosInstance;
    const sos = crearRepositorioSos(cliente, 'senior-1');

    await expect(sos.leerAlerta()).rejects.toBeInstanceOf(SobreFueraDeContrato);
  });

  it('un POST con sobre roto se rechaza, no se activa de mentira', async () => {
    const { cliente } = clienteConPost(() => ({ alert: { id: 42 } }));
    const sos = crearRepositorioSos(cliente, 'senior-1');

    await expect(sos.activar(ACTIVADA)).rejects.toBeInstanceOf(SobreFueraDeContrato);
  });
});
