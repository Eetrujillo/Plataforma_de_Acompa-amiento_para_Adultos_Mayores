import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { PantallaRutina } from '../ui/PantallaRutina';
import type { EstadoRutina } from '../ui/useRutina';
import { actividadRutina, sobreRutina } from './fabricas';
import { crearAlmacenEnMemoria } from '../../../compartido/almacen/almacen';
import { guardarRutina } from '../datos/almacenRutina';
import { useRutina } from '../ui/useRutina';
import { repositorioConPromesasPendientes } from './soporte';

/** S2 / S7 / RG-4: carga, vacío, error y éxito, con la banda de SN-13. */

const TEXTO_VACIO = 'Hoy no tienes actividades';

function armar(estado: EstadoRutina, extra: Partial<Parameters<typeof PantallaRutina>[0]> = {}) {
  const onRecargar = jest.fn();
  const pantalla = render(
    <PantallaRutina
      estado={estado}
      onRecargar={onRecargar}
      ahora={Date.parse('2024-03-15T15:00:00.000Z')}
      timezone="America/Bogota"
      {...extra}
    />,
  );
  return { onRecargar, ...pantalla };
}

describe('PantallaRutina · los cuatro estados (S2, S7, RG-4)', () => {
  it('carga: texto en pantalla y ningún control de salida', () => {
    armar({ tipo: 'cargando' });

    expect(screen.getByText('Cargando tus actividades…')).toBeTruthy();
    // Un spinner sin texto no es señal para el adulto mayor (RG-4).
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('vacío: la bandera con el texto exacto y ninguna salida extra', () => {
    armar({ tipo: 'vacio', dia: '2024-03-15', desactualizada: false });

    expect(screen.getByText(TEXTO_VACIO)).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.queryByText(/Sin conexión/)).toBeNull();
  });

  it('error: una sola salida, con texto que dice qué hacer', () => {
    const { onRecargar } = armar({ tipo: 'error' });

    expect(screen.getByText('No pudimos abrir tu rutina.')).toBeTruthy();
    const salidas = screen.queryAllByRole('button');
    expect(salidas).toHaveLength(1);
    fireEvent.press(salidas[0]!);
    expect(onRecargar).toHaveBeenCalledTimes(1);
  });

  it('éxito: las tarjetas salen en el orden del servidor y sin salida extra', () => {
    armar(
      {
        tipo: 'lista',
        dia: '2024-03-15',
        desactualizada: false,
        actividades: [
          actividadRutina({ id: 'a', title: 'Caminar 20 min', scheduledAt: '2024-03-15T15:00:00.000Z' }),
          actividadRutina({ id: 'b', title: 'Jugar cartas', scheduledAt: '2024-03-15T18:00:00.000Z' }),
          actividadRutina({ id: 'c', title: 'Tomar vitamina', scheduledAt: '2024-03-15T21:00:00.000Z' }),
        ],
      },
    );

    const tarjetas = screen.queryAllByTestId(/^actividad-/);
    expect(tarjetas).toHaveLength(3);
    const etiqueta = (tarjeta: { props: { accessibilityLabel?: string } }) =>
      String(tarjeta.props.accessibilityLabel);
    expect(etiqueta(tarjetas[0]!)).toContain('Caminar 20 min');
    expect(etiqueta(tarjetas[1]!)).toContain('Jugar cartas');
    expect(etiqueta(tarjetas[2]!)).toContain('Tomar vitamina');
  });

  it('éxito: una ocurrencia no aprobada no se dibuja, las demás sí', () => {
    armar({
      tipo: 'lista',
      dia: '2024-03-15',
      desactualizada: false,
      actividades: [
        actividadRutina({
          id: 'no-aprobada',
          title: 'Revisar con la doctora',
          status: 'PENDING_APPROVAL',
          scheduledAt: '2024-03-15T16:00:00.000Z',
        }),
        actividadRutina({ id: 'aprobada', title: 'Jugar cartas', scheduledAt: '2024-03-15T18:00:00.000Z' }),
      ],
    });

    const tarjetas = screen.queryAllByTestId(/actividad-/);
    expect(tarjetas).toHaveLength(1);
    expect(String(tarjetas[0]!.props.accessibilityLabel)).toContain('Jugar cartas');
  });
});

describe('PantallaRutina · banda de copia guardada (SN-13)', () => {
  it('lista desactualizada: la banda aparece junto a la rutina guardada', () => {
    armar({
      tipo: 'lista',
      dia: '2024-03-15',
      desactualizada: true,
      actividades: [actividadRutina({ title: 'Caminar 20 min' })],
    });

    expect(screen.getByText('Sin conexión. Mostrando tu rutina.')).toBeTruthy();
    expect(screen.getByText('Caminar 20 min')).toBeTruthy();
  });

  it('vacío desactualizado: la banda y la bandera vacía juntas, ninguna salida extra', () => {
    armar({ tipo: 'vacio', dia: '2024-03-15', desactualizada: true });

    expect(screen.getByText('Sin conexión. Mostrando tu rutina.')).toBeTruthy();
    expect(screen.getByText(TEXTO_VACIO)).toBeTruthy();
    // Sin red y vacío no es un error: no se agrega una salida que no funciona.
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('lista al día: sin banda', () => {
    armar({
      tipo: 'lista',
      dia: '2024-03-15',
      desactualizada: false,
      actividades: [actividadRutina()],
    });

    expect(screen.queryByText(/Sin conexión/)).toBeNull();
  });
});

describe('PantallaRutina · integración del gancho y la pantalla', () => {
  function PantallaConGancho({
    repositorio,
    almacen,
  }: {
    repositorio: Parameters<typeof useRutina>[0]['repositorio'];
    almacen: ReturnType<typeof crearAlmacenEnMemoria>;
  }) {
    const { estado, recargar } = useRutina({ repositorio, almacen });
    return (
      <PantallaRutina
        estado={estado}
        onRecargar={recargar}
        ahora={Date.parse('2024-03-15T15:00:00.000Z')}
        timezone="America/Bogota"
      />
    );
  }

  it('SN-13: la pantalla muestra primero la copia guardada y después la de la red', async () => {
    const guardada = sobreRutina([actividadRutina({ id: 'a', title: 'Caminar 20 min' })]);
    const almacen = crearAlmacenEnMemoria();
    guardarRutina(almacen, guardada);
    const { repositorio, pendientes } = repositorioConPromesasPendientes();

    render(
      <PantallaConGancho repositorio={repositorio} almacen={almacen} />,
    );

    // La copia local entra sin esperar al servidor.
    expect(screen.getByText('Caminar 20 min')).toBeTruthy();
    expect(screen.getByText(/Sin conexión/)).toBeTruthy();

    await act(async () => {
      pendientes[0]?.resolver(sobreRutina([actividadRutina({ id: 'a', title: 'Caminar 20 min' })]));
    });

    expect(screen.queryByText(/Sin conexión/)).toBeNull();
    expect(screen.getByText('Caminar 20 min')).toBeTruthy();
  });
});

describe('PantallaRutina · la banda del permiso de alarmas (S5, RF-11.4)', () => {
  const BANDA_ALARMAS = 'Activa las alarmas exactas para avisos.';
  const BANDA_NOTIFICACIONES = 'Activa las notificaciones para avisos.';

  function armarConAlarmas(
    alarmas: { notificaciones: 'concedido' | 'noConcedido'; alarmasExactas: 'concedido' | 'noConcedido' | 'noRequerido' } | null,
  ) {
    const onActivarAlarmas = jest.fn();
    render(
      <PantallaRutina
        estado={{ tipo: 'vacio', dia: '2024-03-15', desactualizada: false }}
        onRecargar={jest.fn()}
        ahora={Date.parse('2024-03-15T15:00:00.000Z')}
        timezone="America/Bogota"
        alarmas={alarmas}
        onActivarAlarmas={onActivarAlarmas}
      />,
    );
    return { onActivarAlarmas };
  }

  it('sin verificar (null) no declara nada: no hay banda ni control', () => {
    armarConAlarmas(null);

    expect(screen.queryByText(BANDA_ALARMAS)).toBeNull();
    expect(screen.queryByText(BANDA_NOTIFICACIONES)).toBeNull();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('alarmas exactas no concedidas: lo dice y la acción las activa', () => {
    const { onActivarAlarmas } = armarConAlarmas({
      notificaciones: 'concedido',
      alarmasExactas: 'noConcedido',
    });

    expect(screen.getByText(BANDA_ALARMAS)).toBeTruthy();
    const activar = screen.getByRole('button');
    fireEvent.press(activar);
    expect(onActivarAlarmas).toHaveBeenCalledTimes(1);
  });

  it('notificaciones no concedidas: nombra esa causa, no la de alarmas', () => {
    armarConAlarmas({ notificaciones: 'noConcedido', alarmasExactas: 'noRequerido' });

    expect(screen.getByText(BANDA_NOTIFICACIONES)).toBeTruthy();
    expect(screen.queryByText(BANDA_ALARMAS)).toBeNull();
  });

  it('todo concedido: la banda desaparece y no queda un botón muerto', () => {
    armarConAlarmas({ notificaciones: 'concedido', alarmasExactas: 'concedido' });

    expect(screen.queryByText(BANDA_ALARMAS)).toBeNull();
    expect(screen.queryByText(BANDA_NOTIFICACIONES)).toBeNull();
    expect(screen.queryByRole('button')).toBeNull();
  });
});

describe('PantallaRutina · la banda del SOS está reservada (S11)', () => {
  const estados: Array<[string, EstadoRutina]> = [
    ['cargando', { tipo: 'cargando' }],
    ['vacío', { tipo: 'vacio', dia: '2024-03-15', desactualizada: false }],
    ['error', { tipo: 'error' }],
    [
      'éxito',
      {
        tipo: 'lista',
        dia: '2024-03-15',
        desactualizada: false,
        actividades: [actividadRutina({ id: 'a', title: 'Caminar 20 min' })],
      },
    ],
  ];

  it.each(estados)('en el estado %s el espacio reservado existe y no es un control', (_nombre, estado) => {
    armar(estado);

    // El botón es de P14: acá sólo se reserva el lugar, sin botón muerto.
    // Se consulta incluyendo lo oculto a accesibilidad A PROPÓSITO: la banda es
    // decorativa —por eso está marcada como oculta— y el pin verifica que el
    // espacio existe sin anunciarse como control.
    const banda = screen.getByTestId('banda-sos', { includeHiddenElements: true });
    expect(banda).toBeTruthy();
    expect(screen.queryAllByRole('button', { includeHiddenElements: true })).toHaveLength(
      screen.queryAllByRole('button').length,
    );
  });
});

describe('PantallaRutina · la tarjeta es el control de confirmar (S1, S3, S4, S6, S8)', () => {
  const AHORA = Date.parse('2024-03-15T15:00:00.000Z');

  function listaCon(extra: Partial<Parameters<typeof actividadRutina>[0]> = {}): EstadoRutina {
    return {
      tipo: 'lista',
      dia: '2024-03-15',
      desactualizada: false,
      actividades: [actividadRutina({ id: 'a-1', title: 'Caminar 20 min', ...extra })],
    };
  }

  it('al tocar la tarjeta se confirma la ocurrencia con su id', () => {
    const onConfirmar = jest.fn();
    armar(listaCon(), { onConfirmar });

    fireEvent.press(screen.getByLabelText('10:00, Caminar 20 min, Vencida'));

    expect(onConfirmar).toHaveBeenCalledWith('a-1');
  });

  it('la tarjeta es un botón con etiqueta y pista que nombran la actividad, no «este botón»', () => {
    armar(listaCon(), { onConfirmar: jest.fn() });

    expect(screen.getByRole('button', { name: '10:00, Caminar 20 min, Vencida' })).toBeTruthy();
    expect(screen.getByA11yHint('Marca que ya hiciste Caminar 20 min')).toBeTruthy();
  });

  it('la hora de la marca es la del servidor y sólo aparece cuando el servidor la trajo (S3)', () => {
    // Optimista: el PUT no volvió, la tarjeta no inventa una hora.
    armar(listaCon(), { onConfirmar: jest.fn() });
    expect(screen.queryByText('Hecha a las 10:32')).toBeNull();

    // El servidor respondió con su completedAt: 15:32 UTC son 10:32 en Bogotá.
    armar(listaCon({ completedAt: '2024-03-15T15:32:07.000Z' }));
    expect(screen.getByText('Hecha a las 10:32')).toBeTruthy();
  });

  it('Deshacer vive sólo mientras la ventana está abierta, y su toque deshace (S2, S8)', () => {
    const onDeshacer = jest.fn();
    armar(listaCon({ completedAt: '2024-03-15T15:32:07.000Z' }), {
      onConfirmar: jest.fn(),
      onDeshacer,
      ventanas: new Map([['a-1', AHORA + 5_000]]),
    });

    const chip = screen.getByRole('button', { name: 'Deshacer Caminar 20 min' });
    expect(screen.getByA11yHint('Quita la marca de Caminar 20 min')).toBeTruthy();
    fireEvent.press(chip);
    expect(onDeshacer).toHaveBeenCalledWith('a-1');

    // Ventana vencida: el control desaparece, no queda un botón muerto.
    armar(listaCon({ completedAt: '2024-03-15T15:32:07.000Z' }), {
      onConfirmar: jest.fn(),
      onDeshacer,
      ventanas: new Map([['a-1', AHORA - 1]]),
    });
    expect(screen.queryByRole('button', { name: 'Deshacer Caminar 20 min' })).toBeNull();
    expect(screen.queryByRole('button', { name: '10:00, Caminar 20 min, Completada' })).toBeNull();
  });

  it('el aviso del rechazo se muestra tal como lo manda el servidor (S1, S6)', () => {
    armar(listaCon(), { onConfirmar: jest.fn(), aviso: 'La actividad no está aprobada.' });

    expect(screen.getByText('La actividad no está aprobada.')).toBeTruthy();
  });

  it('sin aviso no hay banda inventada', () => {
    armar(listaCon(), { onConfirmar: jest.fn() });

    expect(screen.queryByText('La actividad no está aprobada.')).toBeNull();
  });
});
