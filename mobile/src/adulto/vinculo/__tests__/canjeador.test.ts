import { crearCanjeador, CanjeFueraDeContrato, type Canjeador } from '../datos/canjeador';
import type { SobreQr } from '../dominio/sobreQr';
import type { AxiosInstance } from 'axios';

/**
 * S3: el cuerpo del canje es exactamente `{ token, acceptedTerms: true }`: la
 * bandera del consentimiento va obligatoria y nada de evidencia se inventa
 * (termsVersion e ipAddress los arma el servidor).
 */
const SOBRE: SobreQr = {
  type: 'senior-pairing',
  token: 'abcdefghijklmnopqrstuvwxyz0123456789-_-AB',
};

const RESPUESTA_201 = {
  token: 'jwt-del-dispositivo',
  senior: { id: '507f1f77bcf86cd799439011', timezone: 'America/Bogota' },
};

interface DobleDeCliente {
  cliente: AxiosInstance;
  apellidos: Array<{ url: string; cuerpo: unknown }>;
}

function clienteConPost(post: (url: string, cuerpo: unknown) => Promise<unknown>): DobleDeCliente {
  const apellidos: Array<{ url: string; cuerpo: unknown }> = [];
  const cliente = {
    post: async (url: string, cuerpo: unknown) => {
      apellidos.push({ url, cuerpo });
      return { data: await post(url, cuerpo) };
    },
  } as unknown as AxiosInstance;
  return { cliente, apellidos };
}

describe('canjeador · el canje envía el cuerpo del contrato, y sólo él (S3)', () => {
  it('manda POST /api/pairing/redeem con { token, acceptedTerms: true } exactamente', async () => {
    const { cliente, apellidos } = clienteConPost(async () => RESPUESTA_201);
    const canjeador: Canjeador = crearCanjeador(cliente);

    const sesion = await canjeador.canjear(SOBRE);

    expect(apellidos).toHaveLength(1);
    expect(apellidos[0]?.url).toBe('/api/pairing/redeem');
    expect(apellidos[0]?.cuerpo).toEqual({ token: SOBRE.token, acceptedTerms: true });
    // Ninguna evidencia inventada por el cliente.
    const cuerpo = apellidos[0]?.cuerpo as Record<string, unknown>;
    expect(Object.keys(cuerpo)).toHaveLength(2);
    expect(cuerpo.termsVersion).toBeUndefined();
    expect(cuerpo.ipAddress).toBeUndefined();
    expect(cuerpo.acceptedTermsAt).toBeUndefined();
    // La sesión nueva sale de la respuesta del servidor.
    expect(sesion).toEqual({
      token: 'jwt-del-dispositivo',
      seniorId: '507f1f77bcf86cd799439011',
      timezone: 'America/Bogota',
    });
  });

  it('una respuesta 201 fuera del contrato es un error, no una sesión inventada', async () => {
    const { cliente } = clienteConPost(async () => ({
      token: 'jwt-del-dispositivo',
      senior: { id: '507f1f77bcf86cd799439011' }, // sin timezone
    }));
    const canjeador = crearCanjeador(cliente);
    await expect(canjeador.canjear(SOBRE)).rejects.toBeInstanceOf(CanjeFueraDeContrato);
  });

  it('un canje rechazado NO se reintenta: un intento, una llamada, punto (S3)', async () => {
    let llamadas = 0;
    const { cliente, apellidos } = clienteConPost(async () => {
      llamadas += 1;
      throw new Error('CONFLICT simulado del transporte');
    });
    const canjeador = crearCanjeador(cliente);

    await expect(canjeador.canjear(SOBRE)).rejects.toBeTruthy();

    expect(llamadas).toBe(1);
    expect(apellidos).toHaveLength(1);
  });

  it('el canje no sabe nada de sesiones previas: no consulta el almacén ni baja el header', async () => {
    // La ruta es pública y el token del QR es la credencial: nada de Authorization.
    const { cliente, apellidos } = clienteConPost(async () => RESPUESTA_201);
    const canjeador = crearCanjeador(cliente);
    await canjeador.canjear(SOBRE);
    expect(apellidos).toHaveLength(1);
  });
});
/**
 * Regresión del teléfono: el cliente exigía que `senior` tuviera EXACTAMENTE dos
 * claves, y el backend devuelve la proyección pública completa. Un 201 válido se
 * rechazaba como fuera de contrato y la pantalla decía «sin conexión» con el
 * token ya consumido. Este pin usa la forma REAL que devolvió el servidor.
 */
describe('canjeador · acepta la proyección real del senior (regresión del teléfono)', () => {
  it('un 201 con el objeto senior completo entrega la sesión', async () => {
    const REAL = {
      token: 'jwt-del-dispositivo',
      senior: {
        id: '6b120437af5df17ae235f9b4',
        email: 'senior+63b3d52563f6@seniors.local',
        fullName: 'Prueba',
        role: 'SENIOR',
        linkStatus: 'LINKED',
        timezone: 'America/Bogota',
        createdAt: '2026-12-04T00:07:23.781Z',
      },
    };
    const { cliente } = clienteConPost(async () => REAL);
    const canjeador: Canjeador = crearCanjeador(cliente);

    await expect(canjeador.canjear(SOBRE)).resolves.toEqual({
      token: 'jwt-del-dispositivo',
      seniorId: '6b120437af5df17ae235f9b4',
      timezone: 'America/Bogota',
    });
  });

  it('sigue rechazando un 201 sin id o sin timezone', async () => {
    const { cliente } = clienteConPost(async () => ({
      token: 'jwt',
      senior: { fullName: 'Prueba', linkStatus: 'LINKED' },
    }));
    const canjeador: Canjeador = crearCanjeador(cliente);

    await expect(canjeador.canjear(SOBRE)).rejects.toBeInstanceOf(CanjeFueraDeContrato);
  });
});
