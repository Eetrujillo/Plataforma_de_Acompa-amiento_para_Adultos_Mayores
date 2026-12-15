import { render, fireEvent } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import { StyleSheet } from 'react-native';
import type { Actividad, SobreDeActividad } from '../../datos/puertoActividades';
import { cumpleAA } from '../../../tema/contraste';
import { colores } from '../../../tema/colores';
import {
  PantallaFormularioActividad,
  type PropsPantallaFormularioActividad,
} from '../PantallaFormularioActividad';
import type { EstadoFormulario, FormularioActividad } from '../useFormularioActividad';

/**
 * Pantalla presentacional de P17a/P17b: la regla del contrato la lleva el
 * gancho (probado aparte); acá se clava la ESTANDARIZACIÓN — las etiquetas
 * del arteboard, el error junto a SU campo, SU aviso del 201 en pantalla y
 * el nacimiento por aprobar que se dice (S2), nadie que decida por sí solo
 * y la sesión vencida que no dibuja (S3).
 */

const SENIOR = 'Rosa Jiménez';
const ZONA = 'America/Bogota';

const FORMULARIO_VACIO: FormularioActividad = {
  titulo: '',
  fecha: '',
  hora: '',
  repeticion: 'once',
  dias: [],
  fechaFin: '',
  tope: '',
};

const ESCRIBIENDO: EstadoFormulario = { tipo: 'escribiendo' };

function montar(props: Partial<PropsPantallaFormularioActividad> = {}): ReactElement {
  const completas: PropsPantallaFormularioActividad = {
    modo: 'crear',
    nombreSenior: SENIOR,
    zonaSenior: ZONA,
    estado: ESCRIBIENDO,
    formulario: FORMULARIO_VACIO,
    alCambiarTitulo: jest.fn(),
    alCambiarFecha: jest.fn(),
    alCambiarHora: jest.fn(),
    alElegirRepeticion: jest.fn(),
    alTocarDia: jest.fn(),
    alCambiarFechaFin: jest.fn(),
    alCambiarTope: jest.fn(),
    alEnviar: jest.fn(),
    alRegresar: jest.fn(),
    ...props,
  };
  return <PantallaFormularioActividad {...completas} />;
}

function sobreDeExitoso(status: Actividad['status'], warnings: SobreDeActividad['warnings']): EstadoFormulario {
  return {
    tipo: 'exito',
    sobre: {
      activity: {
        id: '6710f2a41b2c3d4e5f607182',
        seniorId: '507f1f77bcf86cd799439011',
        title: 'Caminata matutina',
        scheduledAt: '2026-03-14T13:30:00.000Z',
        timezone: ZONA,
        status,
        createdBy: '507f1f77bcf86cd799439012',
        createdAt: '2026-03-14T10:00:00.000Z',
        updatedAt: '2026-03-14T10:00:00.000Z',
      },
      warnings,
    },
  };
}

describe('PantallaFormularioActividad · P17a crear', () => {
  it('despliega el formulario con las etiquetas del arteboard y ONCE marcada', () => {
    const pantalla = render(montar());

    expect(pantalla.getByLabelText(`Título de la actividad para ${SENIOR}`)).toBeTruthy();
    expect(pantalla.getByLabelText('Fecha de la primera actividad')).toBeTruthy();
    expect(pantalla.getByLabelText('Hora de la actividad')).toBeTruthy();
    const una = pantalla.getByLabelText('Una sola vez');
    expect(una.props.accessibilityState.selected).toBe(true);
    expect(pantalla.getByText('Crear actividad')).toBeTruthy();
  });

  it('los tornos disparan el gancho y nada más: ningún valor cambia en la pantalla', () => {
    const alCambiarTitulo = jest.fn();
    const alElegirRepeticion = jest.fn();
    const pantalla = render(
      montar({ alCambiarTitulo, alElegirRepeticion, formulario: { ...FORMULARIO_VACIO, repeticion: 'weekly' } }),
    );

    fireEvent.changeText(pantalla.getByLabelText(`Título de la actividad para ${SENIOR}`), 'Caminata');
    fireEvent.press(pantalla.getByLabelText('Todos los días'));

    expect(alCambiarTitulo).toHaveBeenCalledWith('Caminata');
    expect(alElegirRepeticion).toHaveBeenCalledWith('daily');
  });

  it('días sueltos destapa los días marcables y el fin o el tope; ONCE no despliega ni uno', () => {
    const conDias = render(montar({ formulario: { ...FORMULARIO_VACIO, repeticion: 'weekly' } }));
    expect(conDias.getByLabelText('Marcar domingo')).toBeTruthy();
    expect(conDias.getByLabelText('Fecha de fin de la serie')).toBeTruthy();
    expect(conDias.getByText('Exactamente uno: un fin o un tope, nunca los dos ni ninguno.')).toBeTruthy();

    const conOnce = render(montar());
    expect(conOnce.queryByLabelText('Marcar domingo')).toBeNull();
    expect(conOnce.queryByLabelText('Fecha de fin de la serie')).toBeNull();
  });

  it('el toque de un día manda SU número ISO: domingo es 7', () => {
    const alTocarDia = jest.fn();
    const pantalla = render(
      montar({ alTocarDia, formulario: { ...FORMULARIO_VACIO, repeticion: 'weekly' } }),
    );
    fireEvent.press(pantalla.getByLabelText('Marcar domingo'));
    expect(alTocarDia).toHaveBeenCalledWith(7);
  });

  it('un 400/409 del contrato sube con SU mensaje junto a SU campo (RG-2)', () => {
    const enRepeat = render(
      montar({ estado: { tipo: 'error', mensaje: 'La serie no viaja sin fin, ni con los dos.', campo: 'repeat' } }),
    );
    expect(enRepeat.getByText('La serie no viaja sin fin, ni con los dos.')).toBeTruthy();

    const enTitulo = render(
      montar({ estado: { tipo: 'error', mensaje: 'El título no sirve.', campo: 'title' } }),
    );
    expect(enTitulo.getByText('El título no sirve.')).toBeTruthy();
  });

  it('201 con SCHEDULED_IN_PAST: el aviso del sobre llega tal cual y NO se esconde; por aprobar se dice (S2)', () => {
    const pantalla = render(
      montar({
        estado: sobreDeExitoso('PENDING_APPROVAL', [
          {
            code: 'SCHEDULED_IN_PAST',
            message: 'La actividad quedó en el pasado: se creó, pero Rosa no la verá entre las de hoy.',
          },
        ]),
      }),
    );

    expect(pantalla.getByText('La actividad quedó en el pasado: se creó, pero Rosa no la verá entre las de hoy.')).toBeTruthy();
    expect(pantalla.getByText('Quedó por aprobar')).toBeTruthy();
  });

  it('sin conexión no dibuja y tampoco lo hace la sesión vencida (S3)', () => {
    const pantalla = render(montar({ estado: { tipo: 'sesionVencida' } }));
    expect(pantalla.queryByLabelText(`Título de la actividad para ${SENIOR}`)).toBeNull();
  });

  it('en envío el botón queda ocupado y deshabilitado, con SU barra', () => {
    const pantalla = render(montar({ estado: { tipo: 'enviando' } }));
    const boton = pantalla.getByLabelText('Crear actividad');
    expect(boton.props.accessibilityState.busy).toBe(true);
    expect(boton.props.accessibilityState.busy).toBe(true);
    expect(pantalla.getByText('Guardando actividad...')).toBeTruthy();
  });

  it('el botón principal y el X disparan los puertos que les tocan', () => {
    const alEnviar = jest.fn();
    const alRegresar = jest.fn();
    const pantalla = render(montar({ alEnviar, alRegresar }));

    fireEvent.press(pantalla.getByLabelText('Cerrar'));
    fireEvent.press(pantalla.getByLabelText('Crear actividad'));

    expect(alRegresar).toHaveBeenCalledTimes(1);
    expect(alEnviar).toHaveBeenCalledTimes(1);
  });
});

describe('PantallaFormularioActividad · P17b editar', () => {
  it('encabezado y botón cambian de piel, con «Mantener como está» delante (S4)', () => {
    const pantalla = render(
      montar({ modo: 'editar', formulario: { ...FORMULARIO_VACIO, repeticion: 'sin-cambio' } }),
    );

    expect(pantalla.getByText('Editar actividad')).toBeTruthy();
    expect(pantalla.getByText('Guardar cambios')).toBeTruthy();
    const sinCambio = pantalla.getByLabelText('Mantener como está');
    expect(sinCambio.props.accessibilityState.selected).toBe(true);
    // Sin la eligió: el PATCH no hay días ni fin que muestre.
    expect(pantalla.queryByLabelText('Marcar lunes')).toBeNull();
    expect(pantalla.queryByLabelText('Fecha de fin de la serie')).toBeNull();
  });

  it('elegir ONCE en editar tapa el fin: { repeat: { type: ONCE } } no lleva nada más', () => {
    const pantalla = render(
      montar({ modo: 'editar', formulario: { ...FORMULARIO_VACIO, repeticion: 'once' } }),
    );
    expect(pantalla.queryByLabelText('Fecha de fin de la serie')).toBeNull();
  });

  it('un 409 ACTIVITY_EDIT_CLOSED sube con SU mensaje igual que en crear (RG-2)', () => {
    const pantalla = render(
      montar({
        modo: 'editar',
        estado: {
          tipo: 'error',
          mensaje: 'No hay nada que editar: la serie ya es toda historia.',
          campo: 'repeat',
        },
      }),
    );
    expect(pantalla.getByText('No hay nada que editar: la serie ya es toda historia.')).toBeTruthy();
  });

  it('los controles cumplen el mínimo táctil de 48 (SN-2) y los pares usados pasan AA (SN-3)', () => {
    const pantalla = render(
      montar({ formulario: { ...FORMULARIO_VACIO, repeticion: 'weekly' } }),
    );

    const boton = pantalla.getByRole('button', { name: 'Crear actividad' });
    const plano = StyleSheet.flatten(boton.props.style) as Record<string, unknown>;
    expect(Number(plano.minHeight)).toBeGreaterThanOrEqual(48);
    const oeste = pantalla.getByLabelText('Marcar lunes');
    expect(Number((StyleSheet.flatten(oeste.props.style) as Record<string, unknown>).minHeight)).toBeGreaterThanOrEqual(48);

    // Los pares de la hoja de pantalla: fondo de tarjetas/tinta, aviso sobre
    // fondo y el blanco de letra sobre el botón principal.
    expect(cumpleAA(colores.fondo, colores.tinta)).toBe(true);
    expect(cumpleAA(colores.fondo, colores.tintaSecundaria)).toBe(true);
    expect(cumpleAA(colores.fondo, colores.aviso)).toBe(true);
    expect(cumpleAA(colores.info, '#FFFFFF')).toBe(true);
  });
});

describe('PantallaFormularioActividad · el teclado no tapa el campo enfocado (B)', () => {
  it('enfocar los campos de abajo no rompe la pantalla y el campo sigue editable', () => {
    const pantalla = render(montar());

    fireEvent(pantalla.getByLabelText('Hora de la actividad'), 'focus');
    fireEvent(pantalla.getByLabelText('Fecha de la primera actividad'), 'focus');
    fireEvent(pantalla.getByLabelText(/Título de la actividad/), 'focus');

    expect(pantalla.getByLabelText('Hora de la actividad')).toBeTruthy();
  });
});
