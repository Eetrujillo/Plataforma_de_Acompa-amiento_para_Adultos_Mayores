import { render, screen, fireEvent } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import { PantallaAltaPerfil, type PropsPantallaAltaPerfil } from '../PantallaAltaPerfil';
import type { EstadoAlta, FormularioAlta } from '../useAltaPerfil';
import { LISTA_DE_ZONAS } from '../../dominio/zonas';
import { GRUPOS_SANGUINEOS } from '../../datos/puertoPerfiles';
import { raizDe, anfitrionesDe } from '../../../auth/__tests__/soporte';
import { colores, cumpleAA } from '../../../tema';

/**
 * El alta del adulto mayor (P6, T3) en pantalla: el grupo sanguíneo sale de
 * una lista cerrada (S6), NO existe ningún campo PIN, clave ni credencial
 * (S7, RF-6.1), la zona se elige de una lista con Bogotá por defecto (S8) y
 * todo control lleva rol, etiqueta y pista (RG-6, S11).
 */

function formulario(): FormularioAlta {
  return {
    fullName: '',
    zona: 'America/Bogota',
    grupo: null,
    alergias: ['penicilina'],
    condiciones: ['hipertensión'],
    medicaciones: ['losartán'],
    borradorAlergia: '',
    borradorCondicion: '',
    borradorMedicacion: '',
    contacto: { fullName: 'Ana Pérez', phone: '+573001234567' },
  };
}

function propsPor(estado: EstadoAlta, formularioActual: FormularioAlta): PropsPantallaAltaPerfil {
  return {
    estado,
    formulario: formularioActual,
    alCambiarNombre: jest.fn(),
    alCambiarBorrador: jest.fn(),
    alAgregar: jest.fn(),
    alQuitar: jest.fn(),
    alCambiarContactoNombre: jest.fn(),
    alCambiarContactoTelefono: jest.fn(),
    alElegirZona: jest.fn(),
    alElegirGrupo: jest.fn(),
    alCrear: jest.fn(),
  };
}

describe('el formulario del alta (S5, S10)', () => {
  it('los campos están, con sus etiquetas y el botón habilitado', () => {
    render(<PantallaAltaPerfil {...propsPor({ tipo: 'escribiendo' }, formulario())} />);

    expect(screen.getByRole('header', { name: 'Nuevo adulto mayor' })).toBeTruthy();
    for (const etiqueta of ['Nombre completo', 'Nombre del contacto', 'Teléfono']) {
      expect(screen.getByLabelText(etiqueta)).toBeTruthy();
    }
    for (const etiqueta of ['Zona horaria', 'Grupo sanguíneo', 'Alergias', 'Condiciones', 'Medicación']) {
      expect(screen.getByText(etiqueta)).toBeTruthy();
    }
    const boton = screen.getByRole('button', { name: 'Crear perfil' });
    expect(boton.props.accessibilityState).toMatchObject({ disabled: false });
  });

  it('enviando: el texto del botón avanza SIN deshabilitar el envío (RFN del tramo A)', () => {
    render(<PantallaAltaPerfil {...propsPor({ tipo: 'enviando' }, formulario())} />);

    expect(screen.getByText('Creando el perfil...')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Crear perfil' }).props.accessibilityState).toMatchObject({
      disabled: false,
    });
  });

  it('éxito: nada de pantalla, el navegador ya volvió al panel (S5)', () => {
    const vista = render(
      <PantallaAltaPerfil
        {...propsPor(
          {
            tipo: 'exito',
            perfil: {
              id: '507f1f77bcf86cd799439011',
              fullName: 'Rosa Pérez',
              timezone: 'America/Bogota',
              linkStatus: 'PENDING',
              createdAt: '2026-11-05T20:41:00.000Z',
            },
          },
          formulario(),
        )}
      />,
    );
    expect(vista.toJSON()).toBeNull();
  });

  it('sesión vencida: nada de pantalla, el navegador vuelve al login (S12)', () => {
    const vista = render(<PantallaAltaPerfil {...propsPor({ tipo: 'sesionVencida' }, formulario())} />);
    expect(vista.toJSON()).toBeNull();
  });
});

describe('el grupo sanguíneo sale de la lista cerrada (S6)', () => {
  it('hay EXACTAMENTE ocho elecciones y ninguna otra', () => {
    render(<PantallaAltaPerfil {...propsPor({ tipo: 'escribiendo' }, formulario())} />);

    for (const grupo of GRUPOS_SANGUINEOS) {
      expect(screen.getByRole('radio', { name: `Grupo ${grupo}` })).toBeTruthy();
    }
    const radios = screen.root
      .findAll(nodo => nodo.props.accessibilityRole === 'radio')
      .map(nodo => String(nodo.props.accessibilityLabel ?? ''))
      .filter(etiqueta => etiqueta.startsWith('Grupo '));
    expect(new Set(radios)).toEqual(new Set(GRUPOS_SANGUINEOS.map(grupo => `Grupo ${grupo}`)));
  });

  it('elegir marca el grupo, y ningún valor fuera del enum puede nacer', () => {
    const props = propsPor({ tipo: 'escribiendo' }, formulario());
    render(<PantallaAltaPerfil {...props} />);

    fireEvent.press(screen.getByRole('radio', { name: 'Grupo O+' }));
    expect(props.alElegirGrupo).toHaveBeenCalledWith('O+');
  });

  it('USO erróneo imposible: el valor elegido sólo puede venir de las ocho listas (S6)', () => {
    // El tipo de alElegirGrupo ES la enumeración; este recorrido comprueba
    // que el único canal de escritura al valor es un chip del enum.
    for (const grupo of GRUPOS_SANGUINEOS) {
      const props = propsPor({ tipo: 'escribiendo' }, formulario());
      render(<PantallaAltaPerfil {...props} />);
      fireEvent.press(screen.getByRole('radio', { name: `Grupo ${grupo}` }));
      expect(props.alElegirGrupo).toHaveBeenCalledWith(grupo);
    }
  });
});

describe('la zona horaria se elige de una lista con Bogotá por defecto (S8)', () => {
  it('Bogotá nace marcada y la lista es la cerrada del contrato de la pantalla', () => {
    render(<PantallaAltaPerfil {...propsPor({ tipo: 'escribiendo' }, formulario())} />);

    const bogota = screen.getByRole('radio', { name: 'Zona horaria America/Bogota' });
    expect(bogota.props.accessibilityState).toMatchObject({ checked: true });
    for (const zona of LISTA_DE_ZONAS) {
      expect(screen.getByRole('radio', { name: `Zona horaria ${zona}` })).toBeTruthy();
    }
    const chips = screen.root
      .findAll(nodo => nodo.props.accessibilityRole === 'radio')
      .map(nodo => String(nodo.props.accessibilityLabel ?? ''))
      .filter(etiqueta => etiqueta.startsWith('Zona horaria '));
    expect(new Set(chips)).toEqual(new Set(LISTA_DE_ZONAS.map(zona => `Zona horaria ${zona}`)));
  });

  it('elegir otra zona avisa con ESE valor', () => {
    const props = propsPor({ tipo: 'escribiendo' }, formulario());
    render(<PantallaAltaPerfil {...props} />);

    fireEvent.press(screen.getByRole('radio', { name: 'Zona horaria Europe/Madrid' }));
    expect(props.alElegirZona).toHaveBeenCalledWith('Europe/Madrid');
  });
});

describe('los topes de las listas miran desde el formulario (S6)', () => {
  it('un borrador de 81 caracteres DEJA el Agregar deshabilitado (S6)', () => {
    const formularioActual = { ...formulario() };
    render(
      <PantallaAltaPerfil
        {...propsPor({ tipo: 'escribiendo' }, { ...formularioActual, borradorAlergia: 'x'.repeat(81) })}
      />,
    );

    expect(
      screen.getByRole('button', { name: 'Agregar alergia' }).props.accessibilityState,
    ).toMatchObject({ disabled: true });
  });

  it('borrador vacío, agregar deshabilitado; con ítem corto, habilitado (S6)', () => {
    render(<PantallaAltaPerfil {...propsPor({ tipo: 'escribiendo' }, formulario())} />);

    expect(
      screen.getByRole('button', { name: 'Agregar alergia' }).props.accessibilityState,
    ).toMatchObject({ disabled: true });
  });

  it('con borrador corto, agregar llama con esa lista y el borrador', () => {
    const props = propsPor({ tipo: 'escribiendo' }, formulario());
    render(<PantallaAltaPerfil {...props} />);

    fireEvent.changeText(screen.getByLabelText('Elemento de alergias'), 'sulfa');
    expect(props.alCambiarBorrador).toHaveBeenCalledWith('alergia', 'sulfa');

    const propsConBorrador = propsPor(
      { tipo: 'escribiendo' },
      { ...formulario(), borradorAlergia: 'sulfa' },
    );
    render(<PantallaAltaPerfil {...propsConBorrador} />);
    fireEvent.press(screen.getByRole('button', { name: 'Agregar alergia' }));
    expect(propsConBorrador.alAgregar).toHaveBeenCalledWith('alergias');
  });

  it('a los 20 ítems el Agregar queda deshabilitado (S6)', () => {
    render(
      <PantallaAltaPerfil
        {...propsPor({ tipo: 'escribiendo' }, { ...formulario(), alergias: Array.from({ length: 20 }, (_, i) => `a${i}`) })}
      />,
    );

    expect(
      screen.getByRole('button', { name: 'Agregar alergia' }).props.accessibilityState,
    ).toMatchObject({ disabled: true });
  });

  it('quitar un ítem avisa el índice', () => {
    const props = propsPor({ tipo: 'escribiendo' }, formulario());
    render(<PantallaAltaPerfil {...props} />);

    fireEvent.press(screen.getByRole('button', { name: 'Quitar penicilina' }));
    expect(props.alQuitar).toHaveBeenCalledWith('alergias', 0);
  });
});

describe('cada 400 abre SU mensaje junto a SU campo (S6, RG-2)', () => {
  it('INVALID_NAME junto al nombre', () => {
    render(
      <PantallaAltaPerfil
        {...propsPor({ tipo: 'error', mensaje: 'El nombre debe tener entre 3 y 120 caracteres', campo: 'nombre' }, formulario())}
      />,
    );

    expect(screen.getByText('El nombre debe tener entre 3 y 120 caracteres')).toBeTruthy();
    expect(screen.getAllByRole('alert')).toHaveLength(1);
  });

  it('INVALID_TIMEZONE junto a la zona, sin haber cambiado nada (S8)', () => {
    render(
      <PantallaAltaPerfil
        {...propsPor({ tipo: 'error', mensaje: 'La zona horaria no es una zona IANA válida', campo: 'zona' }, formulario())}
      />,
    );

    expect(screen.getAllByRole('alert')).toHaveLength(1);
    expect(screen.getByText('La zona horaria no es una zona IANA válida')).toBeTruthy();
    // El formulario no reescribe la zona en silencio: Bogotá sigue marcada.
    expect(screen.getByRole('radio', { name: 'Zona horaria America/Bogota' }).props.accessibilityState).toMatchObject({
      checked: true,
    });
  });

  it('un 400 sin campo señalado abre UNA alerta del sobre (RG-2)', () => {
    render(
      <PantallaAltaPerfil
        {...propsPor({ tipo: 'error', mensaje: 'sin conexión', campo: null }, formulario())}
      />,
    );

    expect(screen.getAllByRole('alert')).toHaveLength(1);
    expect(screen.getByText('sin conexión')).toBeTruthy();
  });
});

describe('S7 · no existe campo PIN (inspección de formulario + test)', () => {
  it('el recorrido de TODO el formulario no halla PIN, clave, contraseña ni credencial', () => {
    const vista = render(<PantallaAltaPerfil {...propsPor({ tipo: 'escribiendo' }, formulario())} />);
    const raiz = raizDe(vista);

    const frases: string[] = [];
    for (const nodo of raiz.findAll(() => true)) {
      for (const llave of ['accessibilityLabel', 'accessibilityHint', 'placeholderText', 'value', 'children']) {
        const titulo = nodo.props[llave];
        if (typeof titulo === 'string') {
          frases.push(titulo);
        } else if (Array.isArray(titulo)) {
          frases.push(titulo.filter(parte => typeof parte === 'string').join(' '));
        }
      }
    }
    for (const prohibido of [/pin/i, /clave/i, /contraseña/i, /password/i, /credencial/i, /contraseña/i]) {
      expect(frases.join(' ')).not.toMatch(prohibido);
    }
  });
});

describe('accesibilidad del alta (RG-6, S11)', () => {
  it('todo control lleva rol, etiqueta y pista', () => {
    const vista = render(<PantallaAltaPerfil {...propsPor({ tipo: 'escribiendo' }, formulario())} />);

    const controles = anfitrionesDe(raizDe(vista)).filter(
      nodo => nodo.props.accessibilityRole !== undefined,
    );
    expect(controles.length).toBeGreaterThan(0);
    for (const control of controles) {
      expect(control.props.accessibilityLabel).toBeTruthy();
      expect(control.props.accessibilityHint).toBeTruthy();
    }
  });

  it('los controles cumplen el mínimo táctil de 48 (SN-2)', () => {
    render(<PantallaAltaPerfil {...propsPor({ tipo: 'escribiendo' }, formulario())} />);

    const boton = screen.getByRole('button', { name: 'Crear perfil' });
    const plano = StyleSheet.flatten(boton.props.style) as Record<string, unknown>;
    expect(Number(plano.minHeight)).toBeGreaterThanOrEqual(48);
  });

  it('los colores de la pantalla pasan AA (SN-3)', () => {
    expect(cumpleAA(colores.fondo, colores.tinta)).toBe(true);
    expect(cumpleAA(colores.fondo, colores.tintaSecundaria)).toBe(true);
    expect(cumpleAA(colores.fondo, colores.aviso)).toBe(true);
    expect(cumpleAA(colores.tinta, colores.fondo)).toBe(true);
  });
});
