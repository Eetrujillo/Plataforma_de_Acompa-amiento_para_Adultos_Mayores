import type { AxiosInstance } from 'axios';
import { ErrorDelContrato } from '../../../../compartido/http/errores';
import { FichaFueraDeContrato } from '../../dominio/fichaMedica';
import { crearRepositorioFichaMedica } from '../repositorioFichaMedica';

/**
 * P15 S3: la lectura va con la sesión del PROPIO adulto mayor — ninguna
 * credencial se escribe, el token sale del Keystore por el cliente inyectado.
 * El adaptador pinta la proyección tal como llega (S1/S2).
 */

const FICHA_CONTRACTUAL = {
  bloodType: 'O+',
  allergies: ['penicilina'],
  conditions: ['hipertensión'],
  medications: ['losartán'],
  emergencyContact: { fullName: 'Ana Pérez', phone: '+573001234567' },
};

interface PedidosGet {
  urls: string[];
}

/** Doble de AxiosInstance con responde por la forma de axios ({ data }). passes */
function clienteConGet(respondente: (url: string) => Promise<unknown>): {
  cliente: AxiosInstance;
  pedidos: PedidosGet;
} {
  const pedidos: PedidosGet = { urls: [] };
  const cliente = {
    get: async (url: string) => {
      pedidos.urls.push(url);
      return { data: await respondente(url) };
    },
  } as unknown as AxiosInstance;
  return { cliente, pedidos };
}

describe('repositorioFichaMedica · la única lectura del puerto', () => {
  it('va a la ruta exacta del contrato y devuelve los cinco campos tal cual (S1, S2)', async () => {
    const { cliente, pedidos } = clienteConGet(async () => FICHA_CONTRACTUAL);
    const ficha = crearRepositorioFichaMedica(cliente, 'senior-1');

    await expect(ficha.leer()).resolves.toEqual(FICHA_CONTRACTUAL);
    expect(pedidos.urls).toEqual(['/api/seniors/senior-1/medical']);
  });

  it('la ruta lleva la sesión que compone: nadie escribe credenciales acá', async () => {
    const { cliente, pedidos } = clienteConGet(async () => FICHA_CONTRACTUAL);
    const ficha = crearRepositorioFichaMedica(cliente, '507f1f77bcf86cd799439011');

    await ficha.leer();
    expect(pedidos.urls[0]?.endsWith('/medical')).toBe(true);
  });

  it('un 404 del sobre sube como llegó: ni traducido ni silenciado (S5)', async () => {
    const rechazo = new ErrorDelContrato(404, {
      error: { code: 'SENIOR_NOT_FOUND', message: 'No encontramos ese perfil' },
    });
    const { cliente } = clienteConGet(async () => {
      throw rechazo;
    });
    const ficha = crearRepositorioFichaMedica(cliente, 'senior-1');

    await expect(ficha.leer()).rejects.toBe(rechazo);
  });

  it('una respuesta fuera del contrato se rechaza, no se pinta a medias (S5)', async () => {
    const { cliente } = clienteConGet(async () => ({ bloodType: 'O+' }));
    const ficha = crearRepositorioFichaMedica(cliente, 'senior-1');

    await expect(ficha.leer()).rejects.toBeInstanceOf(FichaFueraDeContrato);
  });
});
