import { fireEvent, render } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import type { ReactElement } from 'react';
import type { Actividad } from '../../datos/puertoActividades';
import { PantallaActividades, type PropsPantallaActividades } from '../PantallaActividades';
import type { EstadoActividades } from '../useActividades';
import { cumpleAA } from '../../../tema/contraste';
import { colores } from '../../../tema/colores';

/**
 * Pantalla P18 presentacional: la rutina el estado lo lleva el gancho.
 * Acá se clava la ESTADARDIZACIÓN del contrato: SU día del sobre, SU orden,
 * el chip por estado, el modal del retiro suave con SU texto del arteboard
 * y el aviso fijo tras el 204 (RG-2, RG-4, RG-5).
 */

const NOMBRE = 'Rosa Jiménez';

function actividadDe(machete: Partial<Actividad> = {}): Actividad {
  return {
    id: '6710f2a41b2c3d4e5f607182',
    seniorId: '507f1f77bcf86cd799439011',
    title: 'Remedios de la mañana',
    // 08:00 de pared en Bogotá — la pantalla muestra SU pared, no la UTC.
    scheduledAt: '2026-03-14T13:00:00.000Z',
    timezone: 'America/Bogota',
    status: 'APPROVED',
    createdBy: '507f1f77bcf86cd799439012',
    createdAt: '2026-03-14T10:00:00.000Z',
    updatedAt: '2026-03-14T10:00:00.000Z',
    ...machete,
  };
}

const EXITO: EstadoActividades = {
  tipo: 'exito',
  fecha: '2026-03-14',
  actividades: [actividadDe()],
};

function montar(props: Partial<PropsPantallaActividades> = {}): ReactElement {
  const completas: PropsPantallaActividades = {
    nombreSenior: NOMBRE,
    estado: EXITO,
    alReintentar: jest.fn(),
    alRegresar: jest.fn(),
    alCrear: jest.fn(),
    alEditar: jest.fn(),
    alRetirarConfirmado: jest.fn(),
    ...props,
  };
  return <PantallaActividades {...completas} />;
}

describe('PantallaActividades · S7 el cuidador asignado no administra', () => {
  it('sin los actos de administrar, la tarjeta no ofrece Editar ni Retirar y sí deja crear', () => {
    // El cuidador asignado crea actividades (quedan pendientes) pero no edita
    // ni retira: la pantalla no ofrece lo que el servidor va a rechazar.
    const pantalla = render(
      <PantallaActividades
        nombreSenior={NOMBRE}
        estado={EXITO}
        alReintentar={jest.fn()}
        alRegresar={jest.fn()}
        alCrear={jest.fn()}
      />,
    );

    expect(pantalla.queryByLabelText(`Editar ${actividadDe().title}`)).toBeNull();
    expect(pantalla.queryByLabelText(`Retirar ${actividadDe().title}`)).toBeNull();
    expect(pantalla.getByLabelText('Nueva actividad')).toBeTruthy();
  });
});

describe('PantallaActividades · estados RG-4', () => {
  it('cargando: el encabezado está y nada miente con datos que no llegaron', () => {
    const pantalla = render(montar({ estado: { tipo: 'cargando' } }));

    expect(pantalla.getByText(`Rutina de ${NOMBRE}`)).toBeTruthy();
    expect(pantalla.getByLabelText('Volver')).toBeTruthy();
    expect(pantalla.queryByText('Remedios de la mañana')).toBeNull();
  });

  it('error: SU mensaje y UNA salida, reintentar', () => {
    const alReintentar = jest.fn();
    const pantalla = render(montar({ estado: { tipo: 'error', mensaje: 'No se pudo leer la rutina.' }, alReintentar }));

    expect(pantalla.getByText('No se pudo leer la rutina.')).toBeTruthy();
    fireEvent.press(pantalla.getByLabelText('Volver a intentar'));
    expect(alReintentar).toHaveBeenCalledTimes(1);
  });

  it('éxito: el día del SOBRE con SU orden, SU pared (08:00 Bogotá, no 13:00 UTC) y SU chip', () => {
    const pantalla = render(
      montar({
        estado: {
          tipo: 'exito',
          fecha: '2026-03-14',
          actividades: [
            actividadDe({ title: 'Caminar 30 minutos', scheduledAt: '2026-03-14T11:30:00.000Z', status: 'PENDING_APPROVAL' }),
            actividadDe(),
          ],
        },
      }),
    );

    expect(pantalla.getByText('La rutina del día 2026-03-14')).toBeTruthy();
    const titulos = pantalla.getAllByText(/Remedios de la mañana|Caminar 30 minutos/);
    expect(titulos[0]!.props.children).toContain('Caminar 30 minutos');
    expect(pantalla.getByText('06:30')).toBeTruthy();
    expect(pantalla.getAllByText('08:00')).toHaveLength(1);
    expect(pantalla.getByText('Por aprobar')).toBeTruthy();
    expect(pantalla.getAllByText('Aprobada')).toHaveLength(1);
  });

  it('día vacío: le dice la verdad y ofrece crear', () => {
    const alCrear = jest.fn();
    const pantalla = render(montar({ estado: { tipo: 'exito', fecha: '2026-03-14', actividades: [] }, alCrear }));

    expect(pantalla.getByText('No hay actividades para este día.')).toBeTruthy();
    fireEvent.press(pantalla.getByText('Nueva actividad'));
    expect(alCrear).toHaveBeenCalledTimes(1);
  });

  it('el aviso del retiro suave es TEXTO FIJO del estado, no del código (HU-016)', () => {
    const pantalla = render(montar({ estado: { ...EXITO, aviso: 'actividadRetirada' } }));
    expect(
      pantalla.getByText('Actividad retirada. Sale de la rutina desde hoy; el pasado queda como historia.'),
    ).toBeTruthy();
  });

  it('la sesión vencida no dibuja una rutina que mienta (S12)', () => {
    const pantalla = render(montar({ estado: { tipo: 'sesionVencida' } }));
    expect(pantalla.queryByText(`Rutina de ${NOMBRE}`)).toBeNull();
  });
});

describe('PantallaActividades · acciones', () => {
  it('editar manda la ACTIVIDAD completa del renglón', () => {
    const alEditar = jest.fn();
    const pantalla = render(montar({ alEditar }));
    fireEvent.press(pantalla.getByLabelText('Editar Remedios de la mañana'));
    expect(alEditar).toHaveBeenCalledWith(expect.objectContaining({ id: '6710f2a41b2c3d4e5f607182' }));
  });

  it('el retiro pasa por el modal: cancelar no manda nada, confirmar manda el id', () => {
    const alRetirarConfirmado = jest.fn();
    const pantalla = render(montar({ alRetirarConfirmado }));

    fireEvent.press(pantalla.getByLabelText('Retirar Remedios de la mañana'));
    const dialogo = pantalla.getByLabelText('Retirar actividad');
    expect(dialogo).toBeTruthy();
    expect(pantalla.getByText(/El pasado queda como historia/)).toBeTruthy();

    fireEvent.press(pantalla.getByLabelText('Dejar la actividad como está'));
    expect(alRetirarConfirmado).not.toHaveBeenCalled();

    fireEvent.press(pantalla.getByLabelText('Retirar Remedios de la mañana'));
    fireEvent.press(pantalla.getByLabelText('Retirar'));
    expect(alRetirarConfirmado).toHaveBeenCalledWith('6710f2a41b2c3d4e5f607182');
  });

  it('cumplida: el chip lo dice con SU hora de pared, no la UTC', () => {
    const pantalla = render(
      montar({
        estado: {
          tipo: 'exito',
          fecha: '2026-03-14',
          actividades: [actividadDe({ completedAt: '2026-03-14T15:04:00.000Z' })],
        },
      }),
    );
    expect(pantalla.getByText('Cumplida a las 10:04')).toBeTruthy();
  });

  it('los mensajes del sobre de la decisión se muestran VERBATIM (RG-2)', () => {
    const pantalla = render(
      montar({
        estado: {
          tipo: 'error',
          mensaje: 'La actividad ya fue decidida; el camino de vuelta es reasignar al cuidador de confianza',
        },
      }),
    );
    expect(
      pantalla.getByText('La actividad ya fue decidida; el camino de vuelta es reasignar al cuidador de confianza'),
    ).toBeTruthy();
  });
});

describe('PantallaActividades · decidir una ocurrencia (P19 · HU-017)', () => {
  const POR_APROBAR = actividadDe({ status: 'PENDING_APPROVAL' });

  it('una fila por aprobar SIN poderDecidir NO ofrece Aprobar ni Rechazar (S2)', () => {
    const pantalla = render(
      montar({ estado: { tipo: 'exito', fecha: '2026-03-14', actividades: [POR_APROBAR] } }),
    );

    expect(pantalla.getByText('Por aprobar')).toBeTruthy();
    expect(pantalla.queryByLabelText(`Aprobar ${POR_APROBAR.title}`)).toBeNull();
    expect(pantalla.queryByLabelText(`Rechazar ${POR_APROBAR.title}`)).toBeNull();
  });

  it('con puedeDecidir ofrece Aprobar y Rechazar como botones declarados (S2 · RG-6)', () => {
    const pantalla = render(
      montar({
        estado: { tipo: 'exito', fecha: '2026-03-14', actividades: [POR_APROBAR] },
        puedeDecidir: true,
        alDecidir: jest.fn(),
      }),
    );

    for (const nombre of [`Aprobar ${POR_APROBAR.title}`, `Rechazar ${POR_APROBAR.title}`]) {
      const boton = pantalla.getByRole('button', { name: nombre });
      expect(boton.props.accessibilityHint).toBeTruthy();
    }
  });

  it('cada botón manda la decisión de ESE renglón: APPROVED directo y REJECTED tras SU confirmación (S1/S3)', () => {
    const alDecidir = jest.fn();
    const pantalla = render(
      montar({
        estado: { tipo: 'exito', fecha: '2026-03-14', actividades: [POR_APROBAR] },
        puedeDecidir: true,
        alDecidir,
      }),
    );

    fireEvent.press(pantalla.getByLabelText(`Aprobar ${POR_APROBAR.title}`));
    expect(alDecidir).toHaveBeenCalledWith(POR_APROBAR.id, 'APPROVED');

    // El rechazo pasa por SU confirmación: la rechazada no aparece nunca en
    // la rutina del adulto mayor.
    fireEvent.press(pantalla.getByLabelText(`Rechazar ${POR_APROBAR.title}`));
    expect(pantalla.getByLabelText('Rechazar actividad')).toBeTruthy();
    fireEvent.press(pantalla.getByLabelText('Rechazar'));
    expect(alDecidir).toHaveBeenCalledWith(POR_APROBAR.id, 'REJECTED');
    expect(alDecidir).toHaveBeenCalledTimes(2);
  });

  it('una fila YA decidida no ofrece los botones aunque pueda decidir: el 409 no se busca (S5)', () => {
    const pantalla = render(
      montar({ estado: EXITO, puedeDecidir: true }),
    );

    expect(pantalla.queryByLabelText(`Aprobar ${actividadDe().title}`)).toBeNull();
    expect(pantalla.queryByLabelText(`Rechazar ${actividadDe().title}`)).toBeNull();
  });

  it('los botones de decisión cumplen el mínimo táctil de 48 (RG-6 · SN-2)', () => {
    const pantalla = render(
      montar({
        estado: { tipo: 'exito', fecha: '2026-03-14', actividades: [POR_APROBAR] },
        puedeDecidir: true,
        alDecidir: jest.fn(),
      }),
    );

    for (const nombre of [`Aprobar ${POR_APROBAR.title}`, `Rechazar ${POR_APROBAR.title}`]) {
      const control = pantalla.getByLabelText(nombre);
      const plano = StyleSheet.flatten(control.props.style) as Record<string, unknown>;
      expect(Number(plano.minHeight)).toBeGreaterThanOrEqual(48);
    }
  });
});

describe('PantallaActividades · decidir una pendiente (P19 · HU-017, S2)', () => {
  const PENDIENTE = actividadDe({ status: 'PENDING_APPROVAL' });
  const APROBADA = actividadDe({
    id: '6710f2a41b2c3d4e5f607190',
    title: 'Fisioterapia',
    scheduledAt: '2026-03-14T15:30:00.000Z',
  });
  const EXITO_PENDIENTE: EstadoActividades = {
    tipo: 'exito',
    fecha: '2026-03-14',
    actividades: [PENDIENTE, APROBADA],
  };

  it('sin el acto de decidir, la tarjeta pendiente NO ofrece Aprobar ni Rechazar', () => {
    // S2/S7: la pantalla no ofrece lo que el servidor va a rechazar — mismo
    // criterio de editar y retirar.
    const pantalla = render(montar({ estado: EXITO_PENDIENTE }));

    expect(pantalla.queryByLabelText(`Aprobar ${PENDIENTE.title}`)).toBeNull();
    expect(pantalla.queryByLabelText(`Rechazar ${PENDIENTE.title}`)).toBeNull();
  });

  it('el acto llega: la pendiente ofrece los DOS y la aprobada ninguno', () => {
    const pantalla = render(
      montar({ estado: EXITO_PENDIENTE, puedeDecidir: true, alDecidir: jest.fn() }),
    );

    expect(pantalla.getByLabelText(`Aprobar ${PENDIENTE.title}`)).toBeTruthy();
    expect(pantalla.getByLabelText(`Rechazar ${PENDIENTE.title}`)).toBeTruthy();
    expect(pantalla.queryByLabelText(`Aprobar ${APROBADA.title}`)).toBeNull();
    expect(pantalla.queryByLabelText(`Rechazar ${APROBADA.title}`)).toBeNull();
  });

  it('Aprobar manda SU decisión APPROVED del renglón SIN confirmación', () => {
    const alDecidir = jest.fn();
    const pantalla = render(montar({ estado: EXITO_PENDIENTE, puedeDecidir: true, alDecidir }));

    fireEvent.press(pantalla.getByLabelText(`Aprobar ${PENDIENTE.title}`));

    expect(alDecidir).toHaveBeenCalledTimes(1);
    expect(alDecidir).toHaveBeenCalledWith('6710f2a41b2c3d4e5f607182', 'APPROVED');
  });

  it('Rechazar pasa por SU confirmación: la rechazada no aparece nunca en la rutina del adulto mayor', () => {
    const alDecidir = jest.fn();
    const pantalla = render(montar({ estado: EXITO_PENDIENTE, puedeDecidir: true, alDecidir }));

    fireEvent.press(pantalla.getByLabelText(`Rechazar ${PENDIENTE.title}`));

    const dialogo = pantalla.getByLabelText('Rechazar actividad');
    expect(dialogo).toBeTruthy();
    expect(pantalla.getByText(/no aparece nunca en la rutina del adulto mayor/)).toBeTruthy();

    // Cancelar no manda nada.
    fireEvent.press(pantalla.getByLabelText('Dejar la actividad como está'));
    expect(alDecidir).not.toHaveBeenCalled();

    // Confirmar manda SU decisión REJECTED del renglón.
    fireEvent.press(pantalla.getByLabelText(`Rechazar ${PENDIENTE.title}`));
    fireEvent.press(pantalla.getByLabelText('Rechazar'));
    expect(alDecidir).toHaveBeenCalledTimes(1);
    expect(alDecidir).toHaveBeenCalledWith('6710f2a41b2c3d4e5f607182', 'REJECTED');
  });

  it('en vuelo: los botones de decidir de ESA actividad no repiten el toque', () => {
    const alDecidir = jest.fn();
    const pantalla = render(
      montar({ estado: EXITO_PENDIENTE, puedeDecidir: true, alDecidir, decidiendo: PENDIENTE.id }),
    );

    fireEvent.press(pantalla.getByLabelText(`Aprobar ${PENDIENTE.title}`));
    fireEvent.press(pantalla.getByLabelText(`Rechazar ${PENDIENTE.title}`));

    expect(alDecidir).not.toHaveBeenCalled();
    expect(pantalla.queryByLabelText('Rechazar actividad')).toBeNull();
  });
});

describe('PantallaActividades · accesibilidad (RG-6, SN-2, SN-3)', () => {
  it('los controles cumplen el mínimo táctil de 48 y los pares usados pasan AA', () => {
    const pantalla = render(montar());

    for (const nombre of ['Volver', 'Editar Remedios de la mañana', 'Retirar Remedios de la mañana', 'Nueva actividad']) {
      const control = pantalla.getByLabelText(nombre);
      const plano = StyleSheet.flatten(control.props.style) as Record<string, unknown>;
      expect(Number(plano.minHeight)).toBeGreaterThanOrEqual(48);
    }

    expect(cumpleAA(colores.fondo, colores.tinta)).toBe(true);
    expect(cumpleAA(colores.fondo, colores.tintaSecundaria)).toBe(true);
    expect(cumpleAA(colores.exitoFondo, colores.exito)).toBe(true);
    expect(cumpleAA(colores.avisoFondo, colores.aviso)).toBe(true);
    expect(cumpleAA(colores.tinta, '#FFFFFF')).toBe(true);
  });
});
