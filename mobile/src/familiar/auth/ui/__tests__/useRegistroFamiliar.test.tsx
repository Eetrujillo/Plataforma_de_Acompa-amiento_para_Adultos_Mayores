import { renderHook, act, waitFor } from '@testing-library/react-native';
import type { RespuestaRegistro } from '../../datos/puertoAutenticacion';
import {
  MENSAJE_SIN_CONSENTIMIENTO,
  useRegistroFamiliar,
} from '../useRegistroFamiliar';
import { errorDe } from '../../__tests__/soporte';

/**
 * P2 (S4, S5, S6, RF-2.1): el casillero bloquea la red, el cuerpo del
 * registro es exacto y los tres 400 caen junto al campo que corresponde.
 */

const RESPUESTA_201: RespuestaRegistro = {
  user: { id: 'u1', email: 'ana@x.com', fullName: 'Ana María' },
  verificationSent: true,
};

interface Datos {
  nombre: string;
  correo: string;
  clave: string;
  acepta: boolean;
}

function nudo(fallo?: unknown): {
  registrarme: jest.Mock;
  registrados: RespuestaRegistro[];
} {
  const registrados: RespuestaRegistro[] = [];
  const registrarme = jest.fn(() =>
    fallo === undefined ? Promise.resolve(RESPUESTA_201) : Promise.reject(fallo),
  );
  return { registrarme, registrados };
}

const DATOS_VALIDOS: Datos = {
  nombre: 'Ana María',
  correo: 'Ana@X.com ',
  clave: 'clave1234',
  acepta: true,
};

function enviar(result: { current: { enviar: (datos: Datos) => void } }, datos: Partial<Datos> = {}) {
  act(() => {
    result.current.enviar({ ...DATOS_VALIDOS, ...datos });
  });
}

describe('useRegistroFamiliar · sin consentimiento la red no sale (S4) y se dice qué falta (C1)', () => {
  // ACTUALIZADO (C1): antes el estado no cambiaba (no-op silencioso); ahora
  // el respuesta es una frase junto al casillero, y el pedido nunca sale.
  it('con el casillero desmarcado no se llama al puerto y se dice qué falta', () => {
    const n = nudo();
    const { result } = renderHook(() => useRegistroFamiliar({ registrarme: n.registrarme, alRegistrarme: jest.fn(r => n.registrados.push(r)) }));

    enviar(result, { acepta: false });

    expect(n.registrarme).not.toHaveBeenCalled();
    expect(result.current.estado).toEqual({
      tipo: 'error',
      mensaje: MENSAJE_SIN_CONSENTIMIENTO,
      campo: 'terminos',
    });
  });

  it('el elemento del cuerpo de la Ley 1581 es exactamente acceptedTerms: true', async () => {
    const n = nudo();
    const alRegistrarme = jest.fn(r => n.registrados.push(r));
    const { result } = renderHook(() => useRegistroFamiliar({ registrarme: n.registrarme, alRegistrarme }));

    enviar(result);

    await waitFor(() => expect(result.current.estado.tipo).toBe('exito'));
    expect(n.registrarme).toHaveBeenCalledWith({
      fullName: 'Ana María',
      email: 'Ana@X.com ',
      password: 'clave1234',
      acceptedTerms: true,
    });
  });
});

describe('useRegistroFamiliar · el cliente ayuda con la clave (RF-2.1)', () => {
  it('clave corta o sin dígito: sin red y el mensaje va a la clave', () => {
    const n = nudo(errorDe(400, 'WEAK_PASSWORD', 'no debería llegar'));
    const { result } = renderHook(() => useRegistroFamiliar({ registrarme: n.registrarme, alRegistrarme: jest.fn() }));

    enviar(result, { clave: 'abcde1' });

    expect(n.registrarme).not.toHaveBeenCalled();
    expect(result.current.estado).toMatchObject({ tipo: 'error', campo: 'clave' });
  });
});

describe('useRegistroFamiliar · los tres 400 junto al campo que corresponde (S6)', () => {
  const casos = [
    { codigo: 'INVALID_EMAIL', mensaje: 'El correo no tiene el formato válido', campo: 'correo' },
    {
      codigo: 'WEAK_PASSWORD',
      mensaje: 'La clave necesita al menos 8 caracteres, con una letra y un número',
      campo: 'clave',
    },
    {
      codigo: 'EMAIL_ALREADY_REGISTERED',
      mensaje: 'Este correo ya tiene una cuenta',
      campo: 'correo',
    },
    {
      codigo: 'TERMS_NOT_ACCEPTED',
      mensaje: 'Debes aceptar los términos y la política de datos',
      campo: 'terminos',
    },
    { codigo: 'INVALID_BODY', mensaje: 'El cuerpo del pedido no es válido', campo: null },
  ] as const;

  for (const caso of casos) {
    it(`${caso.codigo} muestra su mensaje y su campo`, async () => {
      const n = nudo(errorDe(400, caso.codigo, caso.mensaje));
      const { result } = renderHook(() =>
        useRegistroFamiliar({ registrarme: n.registrarme, alRegistrarme: jest.fn() }),
      );

      enviar(result);

      await waitFor(() => expect(result.current.estado.tipo).toBe('error'));
      expect(result.current.estado).toEqual({
        tipo: 'error',
        mensaje: caso.mensaje,
        campo: caso.campo,
      });
    });
  }
});

describe('useRegistroFamiliar · 201 navega al estado de éxito (S5)', () => {
  it('entrega el usuario y verificationSent al navegador', async () => {
    const n = nudo();
    const alRegistrarme = jest.fn(r => n.registrados.push(r));
    const { result } = renderHook(() => useRegistroFamiliar({ registrarme: n.registrarme, alRegistrarme }));

    enviar(result);

    await waitFor(() => expect(result.current.estado.tipo).toBe('exito'));
    expect(alRegistrarme).toHaveBeenCalledWith(RESPUESTA_201);
  });

  it('mientras envía, un envío repetido no vuelve a tocar la red (RFN-1.1)', async () => {
    const registrarme = jest.fn(() => new Promise<RespuestaRegistro>(() => undefined));
    const { result } = renderHook(() =>
      useRegistroFamiliar({ registrarme, alRegistrarme: jest.fn() }),
    );

    enviar(result);
    enviar(result, { correo: 'otra@x.com' });

    expect(registrarme).toHaveBeenCalledTimes(1);
    expect(result.current.estado.tipo).toBe('enviando');
  });
});
