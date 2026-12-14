import { fireEvent, render } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import type { Nota, SobreDeAvance } from '../../../../compartido/bitacora/puertoBitacora';
import { MENSAJE_NOTA_LOCAL } from '../../../../compartido/bitacora/nota';
import { raizDe, type Instancia } from '../../../auth/__tests__/soporte';
import { PantallaBitacora, type PropsPantallaBitacora } from '../PantallaBitacora';
import type { EstadoAvance, EstadoBitacora } from '../useBitacora';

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

/** Las cuatro cifras con un `pending` que NO cierra el invariante: si la
 * pantalla derivara `pending`, este test lo vería cambiar. */
const SOBRE_AVANCE: SobreDeAvance = {
  period: 'week',
  from: '2026-03-09',
  to: '2026-03-15',
  summary: { total: 10, completed: 4, expired: 1, pending: 2 },
};
const SOBRE_AVANCE_VACIO: SobreDeAvance = {
  period: 'week',
  from: '2026-03-09',
  to: '2026-03-15',
  summary: { total: 0, completed: 0, expired: 0, pending: 0 },
};
const AVANCE_EXITO: EstadoAvance = { tipo: 'exito', sobre: SOBRE_AVANCE };

function montar(props: Partial<PropsPantallaBitacora> = {}): ReactElement {
  const completas: PropsPantallaBitacora = {
    nombreSenior: NOMBRE,
    zonaDelPerfil: ZONA,
    estado: EXITO,
    estadoAvance: AVANCE_EXITO,
    alcance: 'day',
    alReintentar: jest.fn(),
    alRegresar: jest.fn(),
    alRetrocederDia: jest.fn(),
    alAvanzarDia: jest.fn(),
    borrador: '',
    enviando: false,
    alCambiarBorrador: jest.fn(),
    alEnviarNota: jest.fn(),
    alCambiarAlcance: jest.fn(),
    alReintentarAvance: jest.fn(),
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
  it('el cambio del texto y el envío avisan al gancho, que es el dueño del borrador', () => {
    const alEnviarNota = jest.fn();
    const alCambiarBorrador = jest.fn();
    const pantalla = render(montar({ alEnviarNota, alCambiarBorrador, borrador: 'Salió al parque' }));

    fireEvent.changeText(pantalla.getByLabelText('Nota del día'), 'Salió al parque y volvió');
    fireEvent.press(pantalla.getByLabelText('Agregar nota'));

    expect(alCambiarBorrador).toHaveBeenCalledWith('Salió al parque y volvió');
    expect(alEnviarNota).toHaveBeenCalledTimes(1);
  });

  it('R3-001: con un envío en vuelo el botón está deshabilitado y no borra el texto', () => {
    const alEnviarNota = jest.fn();
    const pantalla = render(montar({ alEnviarNota, enviando: true, borrador: 'Almuerzo completo' }));

    fireEvent.press(pantalla.getByLabelText('Agregar nota'));

    expect(alEnviarNota).not.toHaveBeenCalled();
    expect(pantalla.getByLabelText('Nota del día').props.value).toBe('Almuerzo completo');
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

describe('PantallaBitacora · la tarjeta de avance (S8)', () => {
  it('las cuatro cifras y el rango son TAL CUAL el sobre: nada se recalcula', () => {
    const pantalla = render(montar());

    expect(pantalla.getByText('Total: 10')).toBeTruthy();
    expect(pantalla.getByText('Completadas: 4')).toBeTruthy();
    expect(pantalla.getByText('Vencidas: 1')).toBeTruthy();
    // `pending` 2 NO es `total − completed − expired`: se muestra como vino.
    expect(pantalla.getByText('Pendientes: 2')).toBeTruthy();
    expect(pantalla.getByText('2026-03-09 a 2026-03-15')).toBeTruthy();
  });

  it('presionar «Semana» pide el alcance `week`; los otros dos igual', () => {
    const alCambiarAlcance = jest.fn();
    const pantalla = render(montar({ alCambiarAlcance }));

    fireEvent.press(pantalla.getByLabelText('Semana'));
    expect(alCambiarAlcance).toHaveBeenLastCalledWith('week');
    fireEvent.press(pantalla.getByLabelText('Día'));
    expect(alCambiarAlcance).toHaveBeenLastCalledWith('day');
    fireEvent.press(pantalla.getByLabelText('Mes'));
    expect(alCambiarAlcance).toHaveBeenLastCalledWith('month');
  });

  it('el alcance activo va marcado con `accessibilityState.selected`', () => {
    const pantalla = render(montar({ alcance: 'week' }));

    expect(pantalla.getByRole('button', { name: 'Semana' }).props.accessibilityState).toEqual({
      selected: true,
    });
    expect(pantalla.getByRole('button', { name: 'Día' }).props.accessibilityState).toEqual({
      selected: false,
    });
    expect(pantalla.getByRole('button', { name: 'Mes' }).props.accessibilityState).toEqual({
      selected: false,
    });
  });

  it('con total === 0 se muestran las CUATRO cifras en cero, no un estado vacío', () => {
    const pantalla = render(
      montar({ estadoAvance: { tipo: 'exito', sobre: SOBRE_AVANCE_VACIO } }),
    );

    expect(pantalla.getByText('Total: 0')).toBeTruthy();
    expect(pantalla.getByText('Completadas: 0')).toBeTruthy();
    expect(pantalla.getByText('Vencidas: 0')).toBeTruthy();
    expect(pantalla.getByText('Pendientes: 0')).toBeTruthy();
  });

  it('el avance cargando no tapa las notas que ya están', () => {
    const pantalla = render(montar({ estadoAvance: { tipo: 'cargando' } }));

    expect(pantalla.getByText('Leyendo el avance…')).toBeTruthy();
    expect(pantalla.getByText('Caminata de la mañana')).toBeTruthy();
  });

  it('el avance en error muestra SU mensaje y UNA salida, sin borrar las notas (RG-4)', () => {
    const alReintentarAvance = jest.fn();
    const pantalla = render(
      montar({
        estadoAvance: {
          tipo: 'error',
          mensaje: 'El período del avance no es válido: usá day, week o month',
        },
        alReintentarAvance,
      }),
    );

    expect(
      pantalla.getByText('El período del avance no es válido: usá day, week o month'),
    ).toBeTruthy();
    fireEvent.press(pantalla.getByLabelText('Reintentar avance'));
    expect(alReintentarAvance).toHaveBeenCalledTimes(1);
    expect(pantalla.getByText('Caminata de la mañana')).toBeTruthy();
  });

  it('la tarjeta está ENCIMA del día: el rango aparece antes que la fila del día', () => {
    const pantalla = render(montar());

    const textoPlano = (nodo: Instancia): string => {
      const hijo = nodo.props.children;
      return typeof hijo === 'string' ? hijo : '';
    };
    const textos = raizDe(pantalla).findAll(nodo => nodo.type === 'Text');
    const indiceRango = textos.findIndex(
      nodo => textoPlano(nodo) === '2026-03-09 a 2026-03-15',
    );
    const indiceDia = textos.findIndex(nodo => textoPlano(nodo) === '2026-03-14');
    expect(indiceRango).toBeGreaterThan(-1);
    expect(indiceDia).toBeGreaterThan(-1);
    expect(indiceRango).toBeLessThan(indiceDia);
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
