import { act, renderHook } from '@testing-library/react-native';
import { ErrorDelContrato, ErrorSinConexion } from '../../../compartido/http/errores';
import { useBitacora } from '../ui/useBitacora';
import {
  MANANA,
  TARDE,
  repositorioConPromesasPendientes,
  type PendienteDeLectura,
} from './soporte';
import type { DiaDeBitacora } from '../../../compartido/bitacora/puertoBitacora';

/**
 * Gancho de la bitácora del ADULTO MAYOR (P20 · T3): una sola lectura del
 * día, con el sobre del SERVIDOR — el día que él resolvió y las notas en SU
 * orden, sin reordenar —. El adulto no escribe: el puerto es de sólo lectura
 * y el `POST` del contrato sería `403` para su sesión (S7). Un 401/sv o
 * `SENIOR_NOT_FOUND` notica al navegador (P16a), igual que la rutina.
 */

const SV_INVALIDO = new ErrorDelContrato(401, {
  error: { code: 'UNAUTHORIZED', message: 'La sesión no es válida' },
});

const PERFIL_AUSENTE = new ErrorDelContrato(404, {
  error: { code: 'SENIOR_NOT_FOUND', message: 'No encontramos ese perfil.' },
});

describe('useBitacora · la lectura del día del servidor', () => {
  /**
   * El patrón probado del suite: la promesa se resuelve o rechaza DENTRO de
   * `act` — fuera, el flush del runner se cuelga en el entorno de node.
   */
  async function montarConLectura(
    decidirLectura: (pendiente: PendienteDeLectura) => void,
    alRevocar?: (error: ErrorDelContrato) => void,
  ) {
    const { repositorio, pendientes } = repositorioConPromesasPendientes();
    const { result } = renderHook(() => useBitacora({ repositorio, alRevocar }));
    expect(pendientes).toHaveLength(1);
    await act(async () => {
      decidirLectura(pendientes[0]!);
    });
    return result;
  }

  it('mientras la lectura corre el estado es cargando', async () => {
    const { repositorio, pendientes } = repositorioConPromesasPendientes();

    const { result } = renderHook(() => useBitacora({ repositorio }));
    expect(result.current.estado).toEqual({ tipo: 'cargando' });
    expect(pendientes).toHaveLength(1);

    await act(async () => {
      pendientes[0]!.resolver({ date: '2026-03-14', notes: [] });
    });
  });

  it('éxito: el día del sobre y las notas en el orden del SERVIDOR, sin reordenar', async () => {
    // La lista llega deliberadamente con la nota de la tarde PRIMERO: lo que
    // se muestra es el orden recibido, nunca uno recalculado en el cliente.
    const sobre: DiaDeBitacora = { date: '2026-03-14', notes: [TARDE, MANANA] };

    const result = await montarConLectura(pendiente => pendiente.resolver(sobre));

    expect(result.current.estado).toEqual({
      tipo: 'exito',
      dia: '2026-03-14',
      notas: [TARDE, MANANA],
    });
  });

  it('un día sin notas es éxito con la lista vacía, no un error (S5)', async () => {
    const sobre: DiaDeBitacora = { date: '2026-03-14', notes: [] };

    const result = await montarConLectura(pendiente => pendiente.resolver(sobre));

    expect(result.current.estado).toEqual({ tipo: 'exito', dia: '2026-03-14', notas: [] });
  });

  it('401: el navegador se entera UNA vez y el estado deja de pintar la bitácora (P16a)', async () => {
    const alRevocar = jest.fn();

    const result = await montarConLectura(
      pendiente => pendiente.rechazar(SV_INVALIDO),
      alRevocar,
    );

    expect(result.current.estado).toEqual({ tipo: 'sesionVencida' });
    expect(alRevocar).toHaveBeenCalledTimes(1);
    expect(alRevocar).toHaveBeenCalledWith(SV_INVALIDO);
  });

  it('404 SENIOR_NOT_FOUND también es vínculo muerto: mismo hilo que la rutina (P16a)', async () => {
    const alRevocar = jest.fn();

    const result = await montarConLectura(
      pendiente => pendiente.rechazar(PERFIL_AUSENTE),
      alRevocar,
    );

    expect(result.current.estado).toEqual({ tipo: 'sesionVencida' });
    expect(alRevocar).toHaveBeenCalledTimes(1);
    expect(alRevocar).toHaveBeenCalledWith(PERFIL_AUSENTE);
  });

  it('un error del contrato que no es revocación sube con SU mensaje (RG-2)', async () => {
    const interno = new ErrorDelContrato(500, {
      error: { code: 'INTERNAL', message: 'El servidor no pudo leer la bitácora.' },
    });

    const result = await montarConLectura(pendiente => pendiente.rechazar(interno));

    expect(result.current.estado).toEqual({
      tipo: 'error',
      mensaje: 'El servidor no pudo leer la bitácora.',
    });
  });

  it('sin conexión: el error es el de compartido y la pantalla tiene UNA salida (RG-4)', async () => {
    const result = await montarConLectura(pendiente =>
      pendiente.rechazar(new ErrorSinConexion()),
    );

    expect(result.current.estado).toEqual({ tipo: 'error', mensaje: 'sin conexión' });
  });

  it('un error ajeno al contrato no inventa texto: cae en el mensaje genérico (RG-2)', async () => {
    const result = await montarConLectura(pendiente => pendiente.rechazar(new Error('boom')));

    expect(result.current.estado).toEqual({ tipo: 'error', mensaje: 'sin conexión' });
  });

  it('la salida única del error vuelve a leer y el éxito reemplaza al fallo (RG-4)', async () => {
    const { repositorio, pendientes } = repositorioConPromesasPendientes();

    const { result } = renderHook(() => useBitacora({ repositorio }));

    await act(async () => {
      pendientes[0]!.rechazar(new ErrorSinConexion());
    });
    expect(result.current.estado).toEqual({ tipo: 'error', mensaje: 'sin conexión' });

    await act(async () => {
      result.current.reintentar();
    });
    expect(pendientes).toHaveLength(2);
    expect(result.current.estado).toEqual({ tipo: 'cargando' });

    await act(async () => {
      pendientes[1]!.resolver({ date: '2026-03-14', notes: [MANANA] });
    });
    expect(result.current.estado).toEqual({
      tipo: 'exito',
      dia: '2026-03-14',
      notas: [MANANA],
    });
  });
});
