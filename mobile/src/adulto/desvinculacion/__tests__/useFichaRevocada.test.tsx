import { act, renderHook } from '@testing-library/react-native';
import { ErrorDelContrato, ErrorSinConexion } from '../../../compartido/http/errores';
import type { CopiaFichaMedica } from '../../medico/datos/almacenFicha';
import type { PuertoFichaMedica } from '../../medico/datos/repositorioFichaMedica';
import type { FichaMedica } from '../../medico/dominio/fichaMedica';
import { useFichaMedica } from '../../medico/ui/useFichaMedica';

/**
 * P16a (RF-16.1) · la revalidación de la ficha ya en pantalla es la otra
 * puerta por la que el teléfono descubre la desvinculación: el familiar
 * puede desvincular el dispositivo MIENTRAS el adulto mira su tarjeta.
 * El sobre dice `401 UNAUTHORIZED` (sv) o `404 SENIOR_NOT_FOUND`; el
 * gancho avisa al NAVEGADOR — la limpieza de la bóveda y el salto a P10
 * son decisión del navegador raíz, no de la tarjeta (S12 del binario
 * familiar, ambas piezas del mismo corte).
 */

const SV_INVALIDO = new ErrorDelContrato(401, {
  error: { code: 'UNAUTHORIZED', message: 'La sesión no es válida' },
});

const PERFIL_AUSENTE = new ErrorDelContrato(404, {
  error: { code: 'SENIOR_NOT_FOUND', message: 'No encontramos ese perfil' },
});

interface Pendiente {
  resolver: (ficha: FichaMedica) => void;
  rechazar: (error: unknown) => void;
}

function preparar(alRevocar: (error: ErrorDelContrato) => void) {
  const pendientes: Pendiente[] = [];
  const puerto: PuertoFichaMedica = {
    leer: () =>
      new Promise<FichaMedica>((resolver, rechazar) => {
        pendientes.push({ resolver, rechazar });
      }),
  };
  let guardada: FichaMedica | null = null;
  const copia: CopiaFichaMedica = {
    guardar: async ficha => {
      guardada = ficha;
    },
    leer: async () => guardada,
    borrar: async () => {
      guardada = null;
      return true;
    },
  };
  const rendered = renderHook(() =>
    useFichaMedica({ ficha: puerto, copia, alRevocar }),
  );
  return { pendientes, alRevocar, ...rendered };
}

/**
 * El montaje en el runner es un efecto PASIVO: corre AL FINAL del `act`.
 * Un `act` vacío lo descarga antes de cualquier rechazo — la revocación
 * llega a una tarjeta VIVA, no a una por montar.
 */
async function montar(): Promise<void> {
  await act(async () => {});
}

describe('useFichaMedica · la revalidación notica la desvinculación (P16a, RF-16.1)', () => {
  beforeEach(montar);

  it('el 401/sv del sobre avisa al navegador UNA vez', async () => {
    const { pendientes, alRevocar, result } = preparar(jest.fn());
    await montar();

    await act(async () => {
      pendientes[0]?.rechazar(SV_INVALIDO);
    });

    expect(alRevocar).toHaveBeenCalledTimes(1);
    expect(alRevocar).toHaveBeenCalledWith(SV_INVALIDO);
    expect(result.current.estado.tipo).toBe('error');
  });

  it('el 404 SENIOR_NOT_FOUND del sobre avisa al navegador UNA vez', async () => {
    const { pendientes, alRevocar } = preparar(jest.fn());
    await montar();

    await act(async () => {
      pendientes[0]?.rechazar(PERFIL_AUSENTE);
    });

    expect(alRevocar).toHaveBeenCalledTimes(1);
    expect(alRevocar).toHaveBeenCalledWith(PERFIL_AUSENTE);
  });

  it('un sin conexión no es desvinculación: el navegador no recibe aviso', async () => {
    const { pendientes, alRevocar } = preparar(jest.fn());
    await montar();

    await act(async () => {
      pendientes[0]?.rechazar(new ErrorSinConexion());
    });

    expect(alRevocar).not.toHaveBeenCalled();
  });

  it('ningún otro código del sobre anuncia el vínculo muerto', async () => {
    const { pendientes, alRevocar } = preparar(jest.fn());
    await montar();

    for (const estado of [
      [404, 'NOT_FOUND'],
      [401, 'ACCOUNT_LOCKED'],
      [409, 'CURRENT_OWNER'],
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
