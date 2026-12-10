import { fireEvent, render } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import type { Nota } from '../../../../compartido/bitacora/puertoBitacora';
import { MENSAJE_NOTA_LOCAL } from '../../../../compartido/bitacora/nota';
import { raizDe, type Instancia } from '../../../auth/__tests__/soporte';
import { PantallaBitacora, type PropsPantallaBitacora } from '../PantallaBitacora';
import type { EstadoBitacora } from '../useBitacora';

/**
 * Pantalla P20 presentacional (HU-021/HU-022 en el binario familiar): el
 * estado lo lleva el gancho. Acá se clava lo del contrato y las reglas
 * globales — el día del SOBRE, el orden del SERVIDOR, la hora de la nota en
 * la zona del perfil (RG-5), los cuatro estados de RG-4, la accesibilidad
 * declarada (RG-6) y el mensaje que es del sobre, no inventado (RG-2).
 */

const NOMBRE = 'Rosa Jiménez';
const ZONA = 'America/Bogota';

function notaDe(id: string, createdAt: string, content: string): Nota {
  return {
    id,
    seniorId: '507f1f77bcf86cd799439011',
    date: '2026-03-14',
    content,
    createdBy: '507f1f77bcf86cd799439012',
    createdAt,
  };
}

// 08:00 y 18:00 de pared en Bogotá — la pantalla muestra ESA pared, no la UTC.
const MANANA = notaDe('6710f2a41b2c3d4e5f607182', '2026-03-14T13:00:00.000Z', 'Caminata de la mañana');
const TARDE = notaDe('6710f2a41b2c3d4e5f607183', '2026-03-14T23:00:00.000Z', 'Almuerzo completo');

const EXITO: EstadoBitacora = { tipo: 'exito', dia: '2026-03-14', notas: [MANANA, TARDE] };

function montar(props: Partial<PropsPantallaBitacora> = {}): ReactElement {
  const completas: PropsPantallaBitacora = {
    nombreSenior: NOMBRE,
    zonaDelPerfil: ZONA,
    estado: EXITO,
    alReintentar: jest.fn(),
    alRegresar: jest.fn(),
    alRetrocederDia: jest.fn(),
    alAvanzarDia: jest.fn(),
    alEnviarNota: jest.fn(),
    ...props,
  };
  return <PantallaBitacora {...completas} />;
}

function controles(raiz: Instancia): Instancia[] {
  return raiz.findAll(nodo => nodo.props.accessibilityRole === 'button');
}

describe('PantallaBitacora · los cuatro estados de RG-4', () => {
  it('cargando: el encabezado está, con texto, y nada miente con notas que no llegaron', () => {
    const pantalla = render(montar({ estado: { tipo: 'cargando' } }));

    expect(pantalla.getByText(`Bitácora de ${NOMBRE}`)).toBeTruthy();
    expect(pantalla.getByText('Leyendo la bitácora del día…')).toBeTruthy();
    expect(pantalla.queryByText('Caminata de la mañana')).toBeNull();
  });

  it('vacío: dice que no hay notas y qué hacer, no un error (RG-4)', () => {
    const pantalla = render(montar({ estado: { tipo: 'exito', dia: '2026-03-14', notas: [] } }));

    expect(pantalla.getByText('Todavía no hay notas de este día')).toBeTruthy();
    expect(pantalla.getByText('Escribí abajo lo que pasó')).toBeTruthy();
    expect(pantalla.queryByLabelText('Volver a intentar')).toBeNull();
  });

  it('error: SU mensaje y UNA sola salida', () => {
    const alReintentar = jest.fn();
    const pantalla = render(
      montar({
        estado: { tipo: 'error', mensaje: 'No encontramos ese perfil.' },
        alReintentar,
      }),
    );

    expect(pantalla.getByText('No encontramos ese perfil.')).toBeTruthy();
    fireEvent.press(pantalla.getByLabelText('Volver a intentar'));
    expect(alReintentar).toHaveBeenCalledTimes(1);
  });

  it('éxito: el día del sobre, el orden del servidor y la hora del servidor en la zona del perfil', () => {
    const pantalla = render(montar());

    expect(pantalla.getByText('2026-03-14')).toBeTruthy();
    expect(pantalla.getByText('Caminata de la mañana')).toBeTruthy();
    expect(pantalla.getByText('Almuerzo completo')).toBeTruthy();
    // 13:00Z y 23:00Z del servidor: 08:00 y 18:00 en Bogotá (RG-5).
    expect(pantalla.getByText('08:00')).toBeTruthy();
    expect(pantalla.getByText('18:00')).toBeTruthy();
  });
});

describe('PantallaBitacora · escribir la nota', () => {
  it('el botón manda lo escrito y el campo es el del contrato', () => {
    const alEnviarNota = jest.fn();
    const pantalla = render(montar({ alEnviarNota }));

    fireEvent.changeText(pantalla.getByLabelText('Nota del día'), 'Salió al parque');
    fireEvent.press(pantalla.getByLabelText('Agregar nota'));

    expect(alEnviarNota).toHaveBeenCalledWith('Salió al parque');
  });

  it('el error del campo se muestra tal como llega (local o del sobre)', () => {
    const pantalla = render(
      montar({
        estado: { tipo: 'exito', dia: '2026-03-14', notas: [], errorDeCampo: MENSAJE_NOTA_LOCAL },
      }),
    );

    expect(pantalla.getByText(MENSAJE_NOTA_LOCAL)).toBeTruthy();
  });

  it('el aviso de nota agregada es un texto fijo del estado', () => {
    const pantalla = render(
      montar({
        estado: { tipo: 'exito', dia: '2026-03-14', notas: [MANANA], aviso: 'notaAgregada' },
      }),
    );

    expect(pantalla.getByText('Nota agregada al día')).toBeTruthy();
  });
});

describe('PantallaBitacora · navegación del día y accesibilidad', () => {
  it('los dos controles del día y el de volver llaman a su acción', () => {
    const alRetrocederDia = jest.fn();
    const alAvanzarDia = jest.fn();
    const alRegresar = jest.fn();
    const pantalla = render(montar({ alRetrocederDia, alAvanzarDia, alRegresar }));

    fireEvent.press(pantalla.getByLabelText('Día anterior'));
    fireEvent.press(pantalla.getByLabelText('Día siguiente'));
    fireEvent.press(pantalla.getByLabelText('Volver'));

    expect(alRetrocederDia).toHaveBeenCalledTimes(1);
    expect(alAvanzarDia).toHaveBeenCalledTimes(1);
    expect(alRegresar).toHaveBeenCalledTimes(1);
  });

  it('RG-6: todo control declara rol, etiqueta y pista', () => {
    const pantalla = render(montar());

    const todos = controles(raizDe(pantalla));
    expect(todos.length).toBeGreaterThanOrEqual(4);
    for (const control of todos) {
      expect(typeof control.props.accessibilityLabel).toBe('string');
      expect((control.props.accessibilityLabel as string).length).toBeGreaterThan(0);
      expect(typeof control.props.accessibilityHint).toBe('string');
      expect((control.props.accessibilityHint as string).length).toBeGreaterThan(0);
    }
  });
});
