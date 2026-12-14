import { Text } from 'react-native';
import { fireEvent, render, screen, within } from '@testing-library/react-native';
import { PantallaBitacora } from '../ui/PantallaBitacora';
import type { EstadoBitacora } from '../ui/useBitacora';
import { MANANA, TARDE } from './soporte';

/**
 * Pantalla P20 del binario ADULTO MAYOR: los cuatro estados de RG-4, el
 * orden y la hora DEL SERVIDOR (S4, RG-5), el día vacío accionable (S5) y la
 * lectura pura — sin compositor, sin borrado: el `POST` de su sesión sería
 * `403` y la UI no ofrece lo que el contrato prohíbe (S7, SN-5). El SOS
 * mantiene su banda reservada en TODOS los estados (SN-10).
 */

function props(estado: EstadoBitacora) {
  return {
    zonaDelPerfil: 'America/Bogota',
    estado,
    alReintentar: jest.fn(),
    alRegresar: jest.fn(),
  };
}

describe('PantallaBitacora · los cuatro estados (RG-4)', () => {
  it('carga: dice qué hace, sin spinner desnudo y sin controles de más', () => {
    render(<PantallaBitacora {...props({ tipo: 'cargando' })} />);

    expect(screen.getByText('Cargando tu bitácora…')).toBeTruthy();
    // SN-11: una sola tarea por pantalla; la única salida visible es Volver.
    expect(screen.getAllByRole('button', { name: 'Volver a tu rutina' })).toHaveLength(1);
    expect(screen.queryByRole('button', { name: 'Probar de vuelta' })).toBeNull();
  });

  it('éxito: la lista se pinta en el orden del SERVIDOR con la hora DEL SERVIDOR (S4, RG-5)', () => {
    // La tarde llega PRIMERO porque así la mandó el servidor: el cliente no
    // reordena. Las horas son createdAt en America/Bogota (UTC-5).
    render(
      <PantallaBitacora
        {...props({ tipo: 'exito', dia: '2026-03-14', notas: [TARDE, MANANA] })}
      />,
    );

    const etiquetas = screen
      .getAllByRole('summary')
      .map(tarjeta => tarjeta.props.accessibilityLabel);
    expect(etiquetas).toEqual([
      '18:00, Almuerzo completo',
      '08:00, Caminata de la mañana',
    ]);
    expect(screen.getByText('Almuerzo completo')).toBeTruthy();
    expect(screen.getByText('Caminata de la mañana')).toBeTruthy();
  });

  it('vacío: el día sin notas dice qué hacer, no falla (S5, SN-14)', () => {
    render(<PantallaBitacora {...props({ tipo: 'exito', dia: '2026-03-14', notas: [] })} />);

    expect(screen.getByText('Todavía no hay notas de este día')).toBeTruthy();
    expect(screen.getByText('Tu familia puede escribirte cómo te fue.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Probar de vuelta' })).toBeNull();
  });

  it('error: el mensaje es el del sobre y hay UNA salida que reintenta (RG-4)', () => {
    render(
      <PantallaBitacora
        {...props({ tipo: 'error', mensaje: 'Sin conexión. Pídele a tu familiar un QR nuevo.' })}
      />,
    );

    expect(screen.getByText('Sin conexión. Pídele a tu familiar un QR nuevo.')).toBeTruthy();
    const salida = screen.getByRole('button', { name: 'Probar de vuelta' });
    expect(screen.getByA11yHint('Vuelve a leer las notas de tu día')).toBeTruthy();

    fireEvent.press(salida);
    // La única salida del estado de error es la única que se ofrece: una.
    expect(
      screen.getAllByRole('button', { name: 'Probar de vuelta' }),
    ).toHaveLength(1);
  });

  it('la salida del error reintenta contra el gancho, no navega (RG-4)', () => {
    const alReintentar = jest.fn();
    render(
      <PantallaBitacora
        zonaDelPerfil="America/Bogota"
        estado={{ tipo: 'error', mensaje: 'sin conexión' }}
        alReintentar={alReintentar}
        alRegresar={jest.fn()}
      />,
    );

    fireEvent.press(screen.getByRole('button', { name: 'Probar de vuelta' }));
    expect(alReintentar).toHaveBeenCalledTimes(1);
  });

  it('sesión vencida: la pantalla no pinta nada — la desvinculación es del navegador (P16a)', () => {
    const pantalla = render(<PantallaBitacora {...props({ tipo: 'sesionVencida' })} />);

    expect(pantalla.toJSON()).toBeNull();
  });
});

describe('PantallaBitacora · el adulto sólo lee (S7, SN-5)', () => {
  it('ningún estado ofrece escribir: sin campo de texto y sin compositor', () => {
    const estados: EstadoBitacora[] = [
      { tipo: 'cargando' },
      { tipo: 'exito', dia: '2026-03-14', notas: [MANANA, TARDE] },
      { tipo: 'exito', dia: '2026-03-14', notas: [] },
      { tipo: 'error', mensaje: 'sin conexión' },
    ];
    for (const estado of estados) {
      const pantalla = render(<PantallaBitacora {...props(estado)} />);
      const raiz = (pantalla as unknown as { UNSAFE_root?: { findAll: (p: unknown) => unknown[] } })
        .UNSAFE_root;
      expect(raiz).toBeDefined();
      const entradas = raiz!.findAll((instancia: { type?: unknown }) =>
        instancia.type === 'TextInput',
      );
      expect(entradas).toHaveLength(0);
      expect(screen.queryByRole('button', { name: 'Agregar nota' })).toBeNull();
      pantalla.unmount();
    }
  });

  it('la vuelta regresa a la rutina: el control vive en la cabecera y nombra el regreso', () => {
    const alRegresar = jest.fn();
    render(
      <PantallaBitacora
        zonaDelPerfil="America/Bogota"
        estado={{ tipo: 'exito', dia: '2026-03-14', notas: [] }}
        alReintentar={jest.fn()}
        alRegresar={alRegresar}
      />,
    );

    fireEvent.press(screen.getByRole('button', { name: 'Volver a tu rutina' }));
    expect(alRegresar).toHaveBeenCalledTimes(1);
  });
});

describe('PantallaBitacora · el SOS no cede su lugar (SN-10)', () => {
  it('el botón del navegador cuelga de SU banda, en el éxito y en el error', () => {
    const estados: EstadoBitacora[] = [
      { tipo: 'cargando' },
      { tipo: 'exito', dia: '2026-03-14', notas: [MANANA] },
      { tipo: 'exito', dia: '2026-03-14', notas: [] },
      { tipo: 'error', mensaje: 'sin conexión' },
    ];
    for (const estado of estados) {
      const pantalla = render(
        <PantallaBitacora {...props(estado)} botonSos={<MensajeSos />} />,
      );
      const banda = screen.getByTestId('banda-sos-bitacora');
      expect(within(banda).getByText('SOS de prueba')).toBeTruthy();
      pantalla.unmount();
    }
  });

  it('sin botón la banda sigue reservada y OCULTA para TalkBack, como hueco declarado', () => {
    const pantalla = render(
      <PantallaBitacora {...props({ tipo: 'exito', dia: '2026-03-14', notas: [] })} />,
    );

    // La banda oculta NO entra en las consultas de accesibilidad del runner
    // (así es como el hueco declarado sale del recorrido de TalkBack): se
    // lee del árbol, como hacen las pruebas de estilos de la rutina.
    const banda = (pantalla as unknown as { UNSAFE_root?: InstanciaDeArbol }).UNSAFE_root;
    expect(banda).toBeDefined();
    const encontradas = banda!.findAll(
      instancia =>
        typeof instancia.type === 'string' && instancia.props.testID === 'banda-sos-bitacora',
    );
    expect(encontradas).toHaveLength(1);
    expect(encontradas[0]!.props.accessibilityElementsHidden).toBe(true);
    expect(encontradas[0]!.props.importantForAccessibility).toBe('no-hide-descendants');
  });
});

/** Sos de prueba: el botón real lo compone el navegador con su estado. */
function MensajeSos(): React.ReactElement {
  return <Text testID="sos-de-prueba">SOS de prueba</Text>;
}

interface InstanciaDeArbol {
  type: unknown;
  props: Record<string, unknown>;
  findAll: (predicado: (hija: InstanciaDeArbol) => boolean) => InstanciaDeArbol[];
}
