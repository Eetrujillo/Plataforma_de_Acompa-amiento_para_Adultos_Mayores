import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import type {
  AsignacionCuidador,
  CuidadorVinculado,
  PuertoRedCuidadores,
  ResultadoRed,
} from '../../../red/datos/puertoRedCuidadores';
import { PantallaAsignaciones, type PropsPantallaAsignaciones } from '../PantallaAsignaciones';

/**
 * Pantalla de asignaciones del perfil (T7 · S4/S5/S6). Consume el puerto
 * inyectado: los dobles son `jest.fn()` que resuelven lo que cada test
 * prende, así la pantalla se prueba con los ESTADOS que el gancho produce
 * (cargando, éxito, error, sesión vencida) y con los avisos fijos.
 */

const SENIOR = '507f1f77bcf86cd799439011';
const ID_JUAN = '507f1f77bcf86cd799439012';
const ID_MARIA = '507f1f77bcf86cd799439013';
const NOMBRE_SENIOR = 'Rosa Jiménez';

const JUAN: CuidadorVinculado = {
  caregiverId: ID_JUAN,
  fullName: 'Juan Cuidador',
  linkedAt: '2026-10-01T10:00:00.000Z',
};

const MARIA: CuidadorVinculado = {
  caregiverId: ID_MARIA,
  fullName: 'María Cuidadora',
  linkedAt: '2026-11-05T20:41:00.000Z',
};

function asignacionDe(cuidador: CuidadorVinculado, trusted: boolean): AsignacionCuidador {
  return {
    seniorId: SENIOR,
    caregiverId: cuidador.caregiverId,
    fullName: cuidador.fullName,
    trusted,
    assignedAt: '2026-11-06T08:00:00.000Z',
  };
}

function exito<T>(datos: T): ResultadoRed<T> {
  return { clase: 'EXITO', datos };
}

function sinConexion(): ResultadoRed<never> {
  return { clase: 'SIN_CONEXION' };
}

/** Un puerto doble: cada método es un jest.fn() que el test prende. */
function puertoFalso(opciones: {
  asignaciones?: ResultadoRed<AsignacionCuidador[]>;
  vinculados?: ResultadoRed<CuidadorVinculado[]>;
}): PuertoRedCuidadores {
  return {
    emitirQrPropio: jest.fn(),
    listarCuidadoresVinculados: jest.fn().mockResolvedValue(opciones.vinculados ?? exito([])),
    listarFamiliarsVinculados: jest.fn(),
    canjearQrDelFamiliar: jest.fn(),
    desvincularCuidador: jest.fn(),
    listarEspacioCuidador: jest.fn(),
    listarAsignacionesDelPerfil: jest.fn().mockResolvedValue(opciones.asignaciones ?? exito([])),
    asignarCuidador: jest.fn().mockResolvedValue({ clase: 'EXITO', datos: asignacionDe(JUAN, false) }),
    cambiarConfianza: jest.fn().mockResolvedValue({ clase: 'EXITO', datos: asignacionDe(JUAN, false) }),
    desasignarCuidador: jest.fn().mockResolvedValue({ clase: 'EXITO', datos: undefined }),
  } as unknown as PuertoRedCuidadores;
}

function montar(red: PuertoRedCuidadores, props: Partial<PropsPantallaAsignaciones> = {}): ReactElement {
  const completas: PropsPantallaAsignaciones = {
    perfil: { id: SENIOR, fullName: NOMBRE_SENIOR },
    red,
    alVolver: jest.fn(),
    ...props,
  };
  return <PantallaAsignaciones {...completas} />;
}

describe('PantallaAsignaciones · estados', () => {
  it('cargando: el encabezado está con el nombre del adulto mayor y nada miente con datos que no llegaron', async () => {
    const pendiente = new Promise<ResultadoRed<AsignacionCuidador[]>>(() => undefined);
    const red = puertoFalso({});
    (red.listarAsignacionesDelPerfil as jest.Mock).mockReturnValue(pendiente);

    const pantalla = render(montar(red));

    expect(pantalla.getByText('Cuidadores asignados')).toBeTruthy();
    expect(pantalla.getByText(`Perfil de ${NOMBRE_SENIOR}`)).toBeTruthy();
    await waitFor(() => expect(pantalla.queryByText('Juan Cuidador')).toBeNull());
  });

  it('éxito: las dos secciones, los nombres de cada lista y la explicación del interruptor (S6)', async () => {
    const pantalla = render(
      montar(
        puertoFalso({
          asignaciones: exito([asignacionDe(JUAN, false)]),
          vinculados: exito([JUAN, MARIA]),
        }),
      ),
    );

    expect(await pantalla.findByText('Cuidadores asignados')).toBeTruthy();
    expect(pantalla.getByText('Juan Cuidador')).toBeTruthy();
    expect(pantalla.getByText('María Cuidadora')).toBeTruthy();
    expect(pantalla.getByText('Agregar de mi red')).toBeTruthy();
    // S6: la explicación nombra el efecto en ESE perfil y el no-retroceso.
    expect(
      pantalla.getByText(
        /las actividades que Juan Cuidador cree para Rosa Jiménez se publican directo, sin pasar por tu aprobación/,
      ),
    ).toBeTruthy();
    expect(pantalla.getByText(/Apagarla no desaprueba lo que ya se publicó/)).toBeTruthy();
  });

  it('sin asignaciones: «Nadie todavía: elegí de tu lista» y la red disponible para elegir', async () => {
    const pantalla = render(
      montar(puertoFalso({ asignaciones: exito([]), vinculados: exito([JUAN]) })),
    );

    expect(await pantalla.findByText('Nadie todavía: elegí de tu lista.')).toBeTruthy();
    expect(pantalla.getByText('Juan Cuidador')).toBeTruthy();
  });

  it('red vacía: el aviso manda a vincular con el QR y recuerda que sin asignación no ve nada', async () => {
    const pantalla = render(
      montar(puertoFalso({ asignaciones: exito([asignacionDe(JUAN, true)]), vinculados: exito([]) })),
    );

    expect(await pantalla.findByText('Juan Cuidador')).toBeTruthy();
    expect(
      pantalla.getByText('Primero vinculá un cuidador con tu QR. Sin asignación no ve nada de este perfil.'),
    ).toBeTruthy();
  });

  it('error: SU mensaje y UNA salida, reintentar', async () => {
    const red = puertoFalso({ asignaciones: sinConexion(), vinculados: exito([]) });
    const pantalla = render(montar(red));

    expect(await pantalla.findByText('sin conexión')).toBeTruthy();
    expect(red.listarAsignacionesDelPerfil as jest.Mock).toHaveBeenCalledTimes(1);

    (red.listarAsignacionesDelPerfil as jest.Mock).mockResolvedValue(
      exito([asignacionDe(JUAN, false)]),
    );
    fireEvent.press(pantalla.getByLabelText('Volver a intentar'));
    await pantalla.findByText('Juan Cuidador');
    expect(red.listarAsignacionesDelPerfil as jest.Mock).toHaveBeenCalledTimes(2);
  });

  it('la sesión vencida no dibuja nada que mienta y avisa al navegador (S12)', async () => {
    const vencida: ResultadoRed<AsignacionCuidador[]> = {
      clase: 'OTRO_ERROR',
      codigo: 'UNAUTHORIZED',
      mensaje: 'La sesión no es válida',
    };
    const alSesionVencida = jest.fn();
    const pantalla = render(montar(puertoFalso({ asignaciones: vencida }), { alSesionVencida }));

    await waitFor(() => expect(alSesionVencida).toHaveBeenCalledTimes(1));
    expect(pantalla.queryByText('Cuidadores asignados')).toBeNull();
  });
});

describe('PantallaAsignaciones · acciones', () => {
  it('«Asignar» manda el cuidador del renglón por el puerto (S4)', async () => {
    const red = puertoFalso({ asignaciones: exito([]), vinculados: exito([JUAN, MARIA]) });
    const pantalla = render(montar(red));

    fireEvent.press(await pantalla.findByLabelText('Asignar a María Cuidadora'));
    expect(red.asignarCuidador as jest.Mock).toHaveBeenCalledWith(SENIOR, ID_MARIA);
    // La cadena asíncrona posterior al toque se asienta DENTRO de act.
    await act(async () => {});
  });

  it('el interruptor apagado al encenderlo manda trusted TRUE por (cuidador × adulto mayor) (S6)', async () => {
    const red = puertoFalso({
      asignaciones: exito([asignacionDe(JUAN, false)]),
      vinculados: exito([]),
    });
    const pantalla = render(montar(red));

    fireEvent.press(await pantalla.findByLabelText('Cuidador de confianza de Juan Cuidador'));
    expect(red.cambiarConfianza as jest.Mock).toHaveBeenCalledWith(SENIOR, ID_JUAN, true);
    // La cadena asíncrona posterior al toque se asienta DENTRO de act.
    await act(async () => {});
  });

  it('el interruptor encendido al apagarlo manda trusted FALSE (S6)', async () => {
    const red = puertoFalso({
      asignaciones: exito([asignacionDe(JUAN, true)]),
      vinculados: exito([]),
    });
    const pantalla = render(montar(red));

    fireEvent.press(await pantalla.findByLabelText('Cuidador de confianza de Juan Cuidador'));
    expect(red.cambiarConfianza as jest.Mock).toHaveBeenCalledWith(SENIOR, ID_JUAN, false);
    // La cadena asíncrona posterior al toque se asienta DENTRO de act.
    await act(async () => {});
  });

  it('«Quitar» pasa por la confirmación con la regla S5: cancelar no manda nada, confirmar manda el id', async () => {
    const red = puertoFalso({
      asignaciones: exito([asignacionDe(JUAN, false)]),
      vinculados: exito([]),
    });
    const pantalla = render(montar(red));

    fireEvent.press(await pantalla.findByLabelText('Quitar a Juan Cuidador'));

    const dialogo = await pantalla.findByLabelText('Quitar cuidador');
    expect(dialogo).toBeTruthy();
    expect(pantalla.getByText(/Las actividades ya aprobadas se mantienen/)).toBeTruthy();
    expect(pantalla.getByText(/vuelven a tu decisión/)).toBeTruthy();

    fireEvent.press(pantalla.getByLabelText('Dejarlo como está'));
    expect(red.desasignarCuidador as jest.Mock).not.toHaveBeenCalled();

    fireEvent.press(pantalla.getByLabelText('Quitar a Juan Cuidador'));
    fireEvent.press(pantalla.getByLabelText('Sí, quitar'));
    expect(red.desasignarCuidador as jest.Mock).toHaveBeenCalledWith(SENIOR, ID_JUAN);
    // La cadena asíncrona posterior al toque se asienta DENTRO de act.
    await act(async () => {});
  });

  it('el 409 ASSIGNMENT_ALREADY_ACTIVE muestra el aviso fijo «ya estaba asignado» y la lista vuelve del servidor', async () => {
    const red = puertoFalso({
      asignaciones: exito([asignacionDe(JUAN, false)]),
      vinculados: exito([JUAN, MARIA]),
    });
    (red.asignarCuidador as jest.Mock).mockResolvedValue({ clase: 'ASSIGNMENT_ALREADY_ACTIVE' });

    const pantalla = render(montar(red));

    fireEvent.press(await pantalla.findByLabelText('Asignar a María Cuidadora'));

    expect(await pantalla.findByText('Ese cuidador ya estaba asignado: la lista se volvió a leer del servidor.')).toBeTruthy();
    expect(red.listarAsignacionesDelPerfil as jest.Mock).toHaveBeenCalledTimes(2);
  });
});
