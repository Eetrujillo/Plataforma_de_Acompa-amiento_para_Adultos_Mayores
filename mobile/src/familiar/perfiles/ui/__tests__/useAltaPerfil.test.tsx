import { renderHook, act } from '@testing-library/react-native';
import { clienteMemoria } from '../../../auth/__tests__/soporte';
import { crearPerfiles } from '../../datos/perfilesApi';
import type { PerfilSenior } from '../../datos/puertoPerfiles';
import { useAltaPerfil, type PuertosAltaPerfil } from '../useAltaPerfil';

/**
 * El gancho del alta (P6, T3): el cuerpo viaja tal como se eligió (S5, S8),
 * el 201 es éxito y avisa al navegador (S5), un 400 del contrato muestra SU
 * mensaje junto al campo sin guardar nada (S6, S8), los topes del contrato
 * valen también en el cliente (S6) y un 401 cierra la sesión (S12).
 */

const ROSA: PerfilSenior = {
  id: '507f1f77bcf86cd799439011',
  fullName: 'Rosa Pérez',
  timezone: 'America/Bogota',
  linkStatus: 'PENDING',
  createdAt: '2026-11-05T20:41:00.000Z',
};

let memoria: ReturnType<typeof clienteMemoria>;
let alCreadoElPerfil: jest.Mock;
let alSesionVencida: jest.Mock;
let puertos: PuertosAltaPerfil;

beforeEach(() => {
  memoria = clienteMemoria();
  alCreadoElPerfil = jest.fn();
  alSesionVencida = jest.fn();
  const perfiles = crearPerfiles(memoria.cliente);
  puertos = {
    crear: perfiles.crear,
    alCreadoElPerfil,
    alSesionVencida,
  };
});

describe('el formulario en casa (S8, S6)', () => {
  it('arranca con Bogotá por defecto (S8), sin grupo y con listas vacías', () => {
    const { result } = renderHook(() => useAltaPerfil(puertos));

    expect(result.current.formulario.zona).toBe('America/Bogota');
    expect(result.current.formulario.grupo).toBeNull();
    expect(result.current.formulario.alergias).toEqual([]);
    expect(result.current.formulario.condiciones).toEqual([]);
    expect(result.current.formulario.medicaciones).toEqual([]);
    expect(result.current.formulario.contacto).toEqual({ fullName: '', phone: '' });
  });

  it('la zona elegida es la que viaja: nada se corrige ni reescribe (S8)', async () => {
    memoria.responder('POST /api/seniors', 201, ROSA);
    const { result } = renderHook(() => useAltaPerfil(puertos));

    act(() => {
      result.current.elegirZona('Europe/Madrid');
      result.current.cambiarNombre('Rosa   María');
    });
    await act(async () => {
      result.current.enviar();
    });

    expect(memoria.pedidos[0]).toMatchObject({
      metodo: 'POST',
      url: '/api/seniors',
      cuerpo: { timezone: 'Europe/Madrid', fullName: 'Rosa María' },
    });
  });

  it('el grupo sale de la lista cerrada del enum (S6)', async () => {
    memoria.responder('POST /api/seniors', 201, ROSA);
    const { result } = renderHook(() => useAltaPerfil(puertos));

    act(() => {
      result.current.elegirGrupo('O-');
      result.current.cambiarNombre('Rosa María');
    });
    await act(async () => {
      result.current.enviar();
    });

    expect((memoria.pedidos[0]!.cuerpo as Record<string, unknown>).bloodType).toBe('O-');
  });

  it('sin grupo elegido no se inventa ninguno: el campo no viaja (S6)', async () => {
    memoria.responder('POST /api/seniors', 201, ROSA);
    const { result } = renderHook(() => useAltaPerfil(puertos));

    act(() => {
      result.current.cambiarNombre('Rosa María');
    });
    await act(async () => {
      result.current.enviar();
    });

    expect((memoria.pedidos[0]!.cuerpo as Record<string, unknown>).bloodType).toBeUndefined();
  });

  it('los ítems colapsan espacios y el borrador queda en casa (S6)', () => {
    const { result } = renderHook(() => useAltaPerfil(puertos));

    act(() => {
      result.current.cambiarBorrador('alergia', '  penicilina  ');
      result.current.agregar('alergias');
    });

    expect(result.current.formulario.alergias).toEqual(['penicilina']);
    expect(result.current.formulario.borradorAlergia).toBe('');
  });
});

describe('los topes del contrato, también en el cliente (S6)', () => {
  it('máximo 20 ítems por lista: el vigesimoprimero no entra (S6)', () => {
    const { result } = renderHook(() => useAltaPerfil(puertos));

    act(() => {
      for (let i = 0; i < 20; i++) {
        result.current.cambiarBorrador('alergia', `alergia ${i}`);
        result.current.agregar('alergias');
      }
    });
    expect(result.current.formulario.alergias).toHaveLength(20);

    act(() => {
      result.current.cambiarBorrador('alergia', 'sulfa');
      result.current.agregar('alergias');
    });
    expect(result.current.formulario.alergias).toHaveLength(20);
  });

  it('máximo 80 caracteres por ítem: uno de 81 no entra (S6)', () => {
    const { result } = renderHook(() => useAltaPerfil(puertos));

    act(() => {
      result.current.cambiarBorrador('condicion', 'x'.repeat(81));
      result.current.agregar('condiciones');
    });

    expect(result.current.formulario.condiciones).toEqual([]);
  });

  it('un ítem vacío no entra y quitar saca el ítem correcto', () => {
    const { result } = renderHook(() => useAltaPerfil(puertos));

    act(() => {
      result.current.cambiarBorrador('medicacion', 'losartán');
      result.current.agregar('medicaciones');
      result.current.cambiarBorrador('medicacion', '   ');
      result.current.agregar('medicaciones');
    });
    expect(result.current.formulario.medicaciones).toEqual(['losartán']);

    act(() => {
      result.current.quitar('medicaciones', 0);
    });
    expect(result.current.formulario.medicaciones).toEqual([]);
  });
});

describe('el éxito del alta (S5)', () => {
  it('201 → exito con la proyección PENDING y el navegador decide el regreso', async () => {
    memoria.responder('POST /api/seniors', 201, ROSA);
    const { result } = renderHook(() => useAltaPerfil(puertos));

    act(() => {
      result.current.cambiarNombre('Rosa María');
      result.current.cambiarContactoNombre('Ana Pérez');
      result.current.cambiarContactoTelefono('+57 300 123 4567');
    });
    await act(async () => {
      result.current.enviar();
    });

    expect(result.current.estado).toEqual({ tipo: 'exito', perfil: ROSA });
    expect(alCreadoElPerfil).toHaveBeenCalledTimes(1);
    expect(alCreadoElPerfil).toHaveBeenCalledWith(ROSA);
    // S5: el cliente NO agrega nada a mano a la lista del panel; el panel
    // vuelve a recargar contra el servidor al regresar. El alta no lista.
    expect(
      memoria.pedidos.some(pedido => pedido.url === '/api/seniors' && pedido.metodo === 'GET'),
    ).toBe(false);
  });

  it('nunca doble envío: mientras está en vuelo, el segundo toque queda fuera', async () => {
    let soltar: ((perfil: PerfilSenior) => void) | undefined;
    const crear = jest
      .fn()
      .mockImplementationOnce(
        () =>
          new Promise<PerfilSenior>(resolve => {
            soltar = resolve;
          }),
      )
      .mockResolvedValue(ROSA);
    const { result } = renderHook(() => useAltaPerfil({ crear, alCreadoElPerfil, alSesionVencida }));

    act(() => {
      result.current.cambiarNombre('Rosa María');
    });
    await act(async () => {
      result.current.enviar();
      result.current.enviar();
    });
    expect(result.current.estado).toEqual({ tipo: 'enviando' });
    expect(crear).toHaveBeenCalledTimes(1);
    expect(alCreadoElPerfil).not.toHaveBeenCalled();

    await act(async () => {
      soltar?.(ROSA);
    });
    expect(result.current.estado).toEqual({ tipo: 'exito', perfil: ROSA });
    expect(alCreadoElPerfil).toHaveBeenCalledTimes(1);
  });
});

describe('un 400 del contrato con SU mensaje señala SU campo (S6, S8)', () => {
  it('INVALID_NAME junto al nombre, sin éxito ni callback', async () => {
    memoria.responder('POST /api/seniors', 400, {
      error: { code: 'INVALID_NAME', message: 'El nombre debe tener entre 3 y 120 caracteres' },
    });
    const { result } = renderHook(() => useAltaPerfil(puertos));

    act(() => {
      result.current.cambiarNombre('Ro');
    });
    await act(async () => {
      result.current.enviar();
    });

    expect(result.current.estado).toEqual({
      tipo: 'error',
      mensaje: 'El nombre debe tener entre 3 y 120 caracteres',
      campo: 'nombre',
    });
    expect(alCreadoElPerfil).not.toHaveBeenCalled();
  });

  it('INVALID_TIMEZONE junto a la zona; NADA se guarda ni se corrige (S8)', async () => {
    memoria.responder('POST /api/seniors', 400, {
      error: { code: 'INVALID_TIMEZONE', message: 'La zona horaria no es una zona IANA válida' },
    });
    const { result } = renderHook(() => useAltaPerfil(puertos));

    act(() => {
      result.current.cambiarNombre('Rosa María');
      result.current.elegirZona('Europe/Madrid');
    });
    await act(async () => {
      result.current.enviar();
    });

    expect(result.current.estado).toEqual({
      tipo: 'error',
      mensaje: 'La zona horaria no es una zona IANA válida',
      campo: 'zona',
    });
    // S8: el formulario NO reescribe la zona ni cae a Bogotá en silencio.
    expect(result.current.formulario.zona).toBe('Europe/Madrid');
    expect(alCreadoElPerfil).not.toHaveBeenCalled();
  });

  it('INVALID_BODY señala el campo del sobre: bloodType es el grupo', async () => {
    memoria.responder('POST /api/seniors', 400, {
      error: {
        code: 'INVALID_BODY',
        message: 'El cuerpo del pedido no tiene el formato esperado',
        details: { field: 'bloodType' },
      },
    });
    const { result } = renderHook(() => useAltaPerfil(puertos));

    act(() => {
      result.current.cambiarNombre('Rosa María');
    });
    await act(async () => {
      result.current.enviar();
    });

    expect(result.current.estado).toEqual({
      tipo: 'error',
      mensaje: 'El cuerpo del pedido no tiene el formato esperado',
      campo: 'sanguineo',
    });
  });

  it('INVALID_EMERGENCY_CONTACT va junto al contacto', async () => {
    memoria.responder('POST /api/seniors', 400, {
      error: {
        code: 'INVALID_EMERGENCY_CONTACT',
        message: 'El contacto de emergencia necesita un nombre y un teléfono válidos',
      },
    });
    const { result } = renderHook(() => useAltaPerfil(puertos));

    act(() => {
      result.current.cambiarNombre('Rosa María');
    });
    await act(async () => {
      result.current.enviar();
    });

    expect(result.current.estado).toEqual({
      tipo: 'error',
      mensaje: 'El contacto de emergencia necesita un nombre y un teléfono válidos',
      campo: 'contacto',
    });
    expect(alCreadoElPerfil).not.toHaveBeenCalled();
  });
});

describe('un 401 del alta cerraría la sesión (S11, S12)', () => {
  it('sesión vencida: aviso al navegador, nada guardado (S12)', async () => {
    memoria.usarSesion({ token: 'jwt-que-dejaba-de-valer' });
    memoria.responder('POST /api/seniors', 401, {
      error: { code: 'UNAUTHORIZED', message: 'La sesión no es válida' },
    });
    const { result } = renderHook(() => useAltaPerfil(puertos));

    act(() => {
      result.current.cambiarNombre('Rosa María');
    });
    await act(async () => {
      result.current.enviar();
    });

    expect(result.current.estado).toEqual({ tipo: 'sesionVencida' });
    expect(alSesionVencida).toHaveBeenCalledTimes(1);
    expect(alCreadoElPerfil).not.toHaveBeenCalled();
  });

  it('sin red: frase del transporte, sin campo, sin guardar (RG-4)', async () => {
    memoria.cortar('POST /api/seniors');
    const { result } = renderHook(() => useAltaPerfil(puertos));

    await act(async () => {
      result.current.enviar();
    });

    expect(result.current.estado).toEqual({ tipo: 'error', mensaje: 'sin conexión', campo: null });
    expect(alCreadoElPerfil).not.toHaveBeenCalled();
  });
});
