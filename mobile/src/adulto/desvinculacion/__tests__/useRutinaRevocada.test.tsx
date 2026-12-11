import { act, renderHook } from '@testing-library/react-native';
import { crearAlmacenEnMemoria } from '../../../compartido/almacen/almacen';
import { ErrorDelContrato, ErrorSinConexion } from '../../../compartido/http/errores';
import { useRutina } from '../../rutina/ui/useRutina';
import { repositorioConPromesasPendientes } from '../../rutina/__tests__/soporte';
import { actividadRutina, sobreRutina } from '../../rutina/__tests__/fabricas';

/**
 * P16a (RF-16.1) · el gancho NOTICIA la revocación. La sesión vieja ya no
 * sirve en el servidor (el familiar subió `sessionVersion` al desvincular el
 * dispositivo, `docs/seniors-api.md` § DELETE /:id/device): el teléfono lo
 * descubre cuando su PROPIA llamada cae con el 401/sv — o con
 * `SENIOR_NOT_FOUND`. El gancho de la rutina avisa al NAVEGADOR — el mismo
 * hilo «un 401 avisa al navegador» del binario familiar (S12) — y NUNCA
 * limpia la sesión ni reintenta por su cuenta: la limpieza de la bóveda es
 * decisión del navegador raíz (P16).
 */

const SV_INVALIDO = new ErrorDelContrato(401, {
  error: { code: 'UNAUTHORIZED', message: 'La sesión no es válida' },
});

function preparar(alRevocar: (error: ErrorDelContrato) => void) {
  const almacen = crearAlmacenEnMemoria();
  const { repositorio, pendientes, escrituras } = repositorioConPromesasPendientes();
  const rendered = renderHook(() => useRutina({ repositorio, almacen, alRevocar }));
  return { pendientes, escrituras, alRevocar, ...rendered };
}

describe('useRutina · la desvinculación detectada avisa al navegador (P16a, RF-16.1)', () => {
  it('el 401/sv al pedir la rutina dispara UN aviso al navegador', async () => {
    const { pendientes, alRevocar } = preparar(jest.fn());

    await act(async () => {
      pendientes[0]?.rechazar(SV_INVALIDO);
    });

    expect(alRevocar).toHaveBeenCalledTimes(1);
    expect(alRevocar).toHaveBeenCalledWith(SV_INVALIDO);
  });

  it('la escritura con la sesión muerta también avisa al navegador (una sola vez)', async () => {
    const { pendientes, escrituras, alRevocar, result } = preparar(jest.fn());

    await act(async () => {
      pendientes[0]?.resolver(
        sobreRutina([actividadRutina({ id: 'a', title: 'Caminar 20 min' })]),
      );
    });

    await act(async () => {
      result.current.confirmar('a');
      escrituras[0]?.rechazar(SV_INVALIDO);
    });

    expect(alRevocar).toHaveBeenCalledTimes(1);
    expect(alRevocar).toHaveBeenCalledWith(SV_INVALIDO);
  });

  it('un sin conexión no es desvinculación: el navegador no recibe aviso', async () => {
    const { pendientes, alRevocar } = preparar(jest.fn());

    await act(async () => {
      pendientes[0]?.rechazar(new ErrorSinConexion());
    });

    expect(alRevocar).not.toHaveBeenCalled();
  });

  it('ningún otro código del sobre anuncia el vínculo muerto', async () => {
    const { pendientes, alRevocar } = preparar(jest.fn());

    for (const estado of [
      [404, 'NOT_FOUND'],
      [401, 'ACCOUNT_LOCKED'],
      [409, 'CURRENT_OWNER'],
      [422, 'VALIDATION_ERROR'],
    ] as const) {
      await act(async () => {
        pendientes[0]?.rechazar(
          new ErrorDelContrato(estado[0], {
            error: { code: estado[1], message: 'error del contrato' },
          }),
        );
      });
    }

    expect(alRevocar).not.toHaveBeenCalled();
  });
});
