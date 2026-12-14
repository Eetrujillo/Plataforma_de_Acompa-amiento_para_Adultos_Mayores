import { render, screen, fireEvent } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import { PantallaPanelFamiliar, type PropsPanelFamiliar } from '../PantallaPanelFamiliar';
import type { PerfilSenior } from '../../datos/puertoPerfiles';
import type { AsignacionEnEspacioCuidador } from '../../../red/dominio/redCuidadores';
import type { EstadoEspacioCuidador } from '../usePanelPerfiles';
import type { AvisoDePerfil } from '../../../dispositivo/ui/useAvisoDesconexion';
import { raizDe, anfitrionesDe, textosDe, type Instancia } from '../../../auth/__tests__/soporte';
import { colores, cumpleAA } from '../../../tema';

/**
 * El panel del familiar (P5, T2) en pantalla (S1, S2, S3, S4, S10, S11): el
 * orden es del servidor, la lista vacía es un éxito accionable, no se
 * inventan métricas que el contrato no da, y el error tiene UNA salida.
 */

const ROSA: PerfilSenior = {
  id: '507f1f77bcf86cd799439011',
  fullName: 'Rosa Pérez',
  timezone: 'America/Bogota',
  linkStatus: 'PENDING',
  createdAt: '2026-11-05T20:41:00.000Z',
};

const PEDRO: PerfilSenior = {
  id: '507f1f77bcf86cd799439012',
  fullName: 'Pedro Gómez',
  timezone: 'America/Lima',
  linkStatus: 'LINKED',
  createdAt: '2026-10-01T10:00:00.000Z',
};

function propsPor(estado: PropsPanelFamiliar['estado']): PropsPanelFamiliar {
  return {
    estado,
    alCerrarSesion: jest.fn(),
    alReintentar: jest.fn(),
    alRefrescarPerfil: jest.fn(),
    alCrearPerfil: jest.fn(),
  };
}

describe('los cuatro estados del panel (RG-4, S10)', () => {
  it('carga con texto, no con un spinner desnudo', () => {
    render(<PantallaPanelFamiliar {...propsPor({ tipo: 'cargando' })} />);

    expect(screen.getByText('Buscando tus adultos mayores...')).toBeTruthy();
    expect(screen.getByRole('header', { name: 'Panel del familiar' })).toBeTruthy();
  });

  it('éxito muestra los perfiles con SU orden y SU estado de vínculo (S1, S5)', () => {
    render(<PantallaPanelFamiliar {...propsPor({ tipo: 'exito', seniors: [ROSA, PEDRO] })} />);

    expect(screen.getByText('Rosa Pérez')).toBeTruthy();
    expect(screen.getByText('Pedro Gómez')).toBeTruthy();
    // S5: el recién creado nace PENDING y se muestra como pendiente.
    expect(screen.getByText('Pendiente de vincular')).toBeTruthy();
    expect(screen.getByText('Vinculado')).toBeTruthy();
    // El orden renderizado es el de la lista, no otro (S1).
    const textos = textosDe(screen.root as unknown as Instancia).map(nodo =>
      String(nodo.props.children ?? ''),
    );
    expect(textos.indexOf('Rosa Pérez')).toBeLessThan(textos.indexOf('Pedro Gómez'));
  });

  it('éxito con lista vacía es el texto accionable propio del panel (S1, S3)', () => {
    render(<PantallaPanelFamiliar {...propsPor({ tipo: 'exito', seniors: [] })} />);

    expect(screen.getByText('Todavía no acompañás a nadie.')).toBeTruthy();
    expect(
      screen.getByText('Creá el perfil del adulto mayor para poder vincular su teléfono.'),
    ).toBeTruthy();
    // Nada dice «no hay datos»: el texto dice qué hacer (S3).
    expect(screen.queryByText(/no hay datos/i)).toBeNull();
  });

  it('el vacío lleva a crear el perfil del adulto mayor (S3)', () => {
    const props = propsPor({ tipo: 'exito', seniors: [] });
    render(<PantallaPanelFamiliar {...props} />);

    fireEvent.press(screen.getByRole('button', { name: 'Crear perfil' }));
    expect(props.alCrearPerfil).toHaveBeenCalledTimes(1);
  });

  it('error con SU mensaje y UNA sola salida (RG-4)', () => {
    const props = propsPor({ tipo: 'error', mensaje: 'sin conexión' });
    render(<PantallaPanelFamiliar {...props} />);

    expect(screen.getByText('sin conexión')).toBeTruthy();
    // El cierre de sesión es un control propio del panel; las demás salidas
    // siguen siendo UNA sola (RG-4): «Volver a intentar».
    expect(screen.getByRole('button', { name: 'Volver a intentar' })).toBeTruthy();
    const botones = screen.root
      .findAll(
        nodo => typeof nodo.type === 'string' && nodo.props.accessibilityRole === 'button',
      )
      .filter(boton => boton.props.accessibilityLabel !== 'Cerrar sesión');
    expect(botones).toHaveLength(1);
    fireEvent.press(screen.getByRole('button', { name: 'Volver a intentar' }));
    expect(props.alReintentar).toHaveBeenCalledTimes(1);
  });

  it('sesión vencida (S12): el panel no dibuja nada, el navegador vuelve al login', () => {
    const vista = render(<PantallaPanelFamiliar {...propsPor({ tipo: 'sesionVencida' })} />);
    expect(vista.toJSON()).toBeNull();
  });
});

describe('el panel no inventa datos que el contrato no da (S4)', () => {
  it('sin conteos de actividades, ni progreso del día, ni estado de SOS', () => {
    render(<PantallaPanelFamiliar {...propsPor({ tipo: 'exito', seniors: [ROSA, PEDRO] })} />);

    const reunidos = textosDe(screen.root as unknown as Instancia)
      .map(nodo => String(nodo.props.children ?? ''))
      .join(' ');
    for (const prohibido of [/actividad/i, /progreso/i, /\bsos\b/i, /completad/i, /vencid/i]) {
      expect(reunidos).not.toMatch(prohibido);
    }
  });

  it('cada tarjeta muestra sólo la proyección pública del contrato (S4)', () => {
    render(<PantallaPanelFamiliar {...propsPor({ tipo: 'exito', seniors: [ROSA] })} />);

    expect(screen.getByText('Rosa Pérez')).toBeTruthy();
    expect(screen.getByText('Pendiente de vincular')).toBeTruthy();
    expect(screen.getByText('Zona horaria: America/Bogota')).toBeTruthy();
  });
});

describe('el 404 del detalle (S2)', () => {
  it('el mensaje del contrato se muestra EXACTO y no hay rastro del sobre (S2)', () => {
    render(
      <PantallaPanelFamiliar {...propsPor({ tipo: 'error', mensaje: 'No encontramos ese perfil' })} />,
    );

    expect(screen.getByText('No encontramos ese perfil')).toBeTruthy();
    const reunidos = textosDe(screen.root as unknown as Instancia)
      .map(nodo => String(nodo.props.children ?? ''))
      .join(' ');
    // Nunca un 403, ni el código del sobre, ni un volcado (RG-1).
    expect(reunidos).not.toMatch(/403/);
    expect(reunidos).not.toMatch(/SENIOR_NOT_FOUND/);
    expect(reunidos).not.toMatch(/"error"/);
  });
});

describe('el refresco de vínculo de una tarjeta', () => {
  it('el botón Actualizar pide ese perfil, con SU id', () => {
    const props = propsPor({ tipo: 'exito', seniors: [ROSA] });
    render(<PantallaPanelFamiliar {...props} />);

    fireEvent.press(screen.getByRole('button', { name: 'Actualizar Rosa Pérez' }));
    expect(props.alRefrescarPerfil).toHaveBeenCalledWith('507f1f77bcf86cd799439011');
  });
});

describe('accesibilidad del panel (RG-6, S11)', () => {
  it('todo control lleva rol, etiqueta y pista', () => {
    const vista = render(<PantallaPanelFamiliar {...propsPor({ tipo: 'exito', seniors: [ROSA, PEDRO] })} />);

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
    render(<PantallaPanelFamiliar {...propsPor({ tipo: 'exito', seniors: [ROSA] })} />);

    const boton = screen.getByRole('button', { name: 'Crear perfil' });
    const plano = StyleSheet.flatten(boton.props.style) as Record<string, unknown>;
    expect(Number(plano.minHeight)).toBeGreaterThanOrEqual(48);
  });

  it('los colores de la pantalla pasan AA (SN-3)', () => {
    expect(cumpleAA(colores.fondo, colores.tinta)).toBe(true);
    expect(cumpleAA(colores.fondo, colores.tintaSecundaria)).toBe(true);
    expect(cumpleAA(colores.fondo, colores.aviso)).toBe(true);
    expect(cumpleAA(colores.fondo, colores.exito)).toBe(true);
    expect(cumpleAA(colores.tinta, colores.fondo)).toBe(true);
  });
});

/**
/**
 * P24 · T1: la banda del aviso de desconexión vive SOBRE la lista y se pasa
 * como prop OPCIONAL — sin ella el panel sigue presentacional y no promete
 * lo que no cablea.
 */
const AVISO_ROSA: AvisoDePerfil = {
  seniorId: '507f1f77bcf86cd799439011',
  lastSeenAt: '2026-03-14T13:00:00.000Z',
};

function propsConAviso(
  estado: PropsPanelFamiliar['estado'],
  avisos: AvisoDePerfil[] = [AVISO_ROSA],
): PropsPanelFamiliar {
  return {
    ...propsPor(estado),
    avisoDesconexion: { avisos, estadoCanal: 'conectado', alDescartar: jest.fn() },
  };
}

/**
 * P7/T3: la entrada al flujo del QR existe para los DOS estados de vínculo:
 * el perfil pendiente emite su primer código y el perfil vinculado — S4 ·
 * revinculación — vincula un teléfono nuevo con el aviso de reemplazo.
 */
describe('la entrada al QR (P7/T3, S4 de la revinculación)', () => {
  it('ofrece emitir el QR del perfil pendiente, y el toque avisa con ESE perfil', () => {
    const alEmitirQr = jest.fn();
    render(
      <PantallaPanelFamiliar
        {...propsPor({ tipo: 'exito', seniors: [ROSA] })}
        alEmitirQr={alEmitirQr}
      />,
    );

    const emitir = screen.getByRole('button', { name: 'Emitir el código QR de Rosa Pérez' });
    fireEvent.press(emitir);

    expect(alEmitirQr).toHaveBeenCalledTimes(1);
    expect(alEmitirQr).toHaveBeenCalledWith(ROSA);
    // Un perfil pendiente NO ofrece el camino del reemplazo: no hay teléfono que reemplazar.
    expect(screen.queryByRole('button', { name: /Vincular un teléfono nuevo/ })).toBeNull();
  });

  it('ofrece «Vincular un teléfono nuevo» en el perfil ya vinculado, y el toque avisa con ESE perfil (S4)', () => {
    const alEmitirQr = jest.fn();
    render(
      <PantallaPanelFamiliar
        {...propsPor({ tipo: 'exito', seniors: [PEDRO] })}
        alEmitirQr={alEmitirQr}
      />,
    );

    fireEvent.press(
      screen.getByRole('button', { name: 'Vincular un teléfono nuevo de Pedro Gómez' }),
    );
    expect(alEmitirQr).toHaveBeenCalledTimes(1);
    expect(alEmitirQr).toHaveBeenCalledWith(PEDRO);
    // El perfil vinculado ya no entra por «Emitir código QR»: entra por el reemplazo.
    expect(screen.queryByRole('button', { name: /Emitir el código QR/ })).toBeNull();
  });

  it('sin la prop no aparece ningún control de QR: el panel no promete lo que no cablea', () => {
    render(<PantallaPanelFamiliar {...propsPor({ tipo: 'exito', seniors: [ROSA] })} />);

    expect(screen.queryByRole('button', { name: /Emitir el código QR/ })).toBeNull();
  });
});

/** Una asignación del espacio cuidador (S4): la tarjeta sólo la proyecta. */
const ELVIRA: AsignacionEnEspacioCuidador = {
  seniorId: '507f1f77bcf86cd799439099',
  fullName: 'Doña Elvira',
  trusted: true,
  assignedAt: '2026-12-01T12:00:00.000Z',
};

const LUZ: AsignacionEnEspacioCuidador = {
  seniorId: '507f1f77bcf86cd799439098',
  fullName: 'Luz María',
  trusted: false,
  assignedAt: '2026-12-02T12:00:00.000Z',
};

function propsConCuidador(
  estado: PropsPanelFamiliar['estado'],
  estadoCuidador: EstadoEspacioCuidador,
): PropsPanelFamiliar {
  return {
    estado,
    estadoCuidador,
    alCerrarSesion: jest.fn(),
    alReintentar: jest.fn(),
    alReintentarCuidador: jest.fn(),
    alRefrescarPerfil: jest.fn(),
    alCrearPerfil: jest.fn(),
    alAbrirRutina: jest.fn(),
  };
}

/**
 * El espacio cuidador (T6, S1, S7 del `odd/tasks/rol-cuidador.md`): tarjetas
 * de las personas que otro familiar asignó, chip de confianza y UNA acción —
 * «Ver rutina». NUNCA administra: ni «Crear perfil», ni QR, ni red, ni
 * desvinculación (S7).
 */
describe('el espacio cuidador (T6, S1, S7)', () => {
  it('muestra SUS asignaciones con el chip de confianza y UNA acción por tarjeta (S7)', () => {
    render(
      <PantallaPanelFamiliar
        {...propsConCuidador(
          { tipo: 'exito', seniors: [] },
          { tipo: 'exito', asignaciones: [ELVIRA, LUZ] },
        )}
        alVerRutinaAsignada={jest.fn()}
      />,
    );

    expect(screen.getByRole('header', { name: 'Personas a quienes cuido' })).toBeTruthy();
    expect(screen.getByText('Doña Elvira')).toBeTruthy();
    expect(screen.getByText('Luz María')).toBeTruthy();
    // El chip es SOLO de la asignación de confianza (S6).
    expect(screen.getAllByText('Cuidador de confianza')).toHaveLength(1);
    // UNA acción por tarjeta (S7).
    expect(screen.getByRole('button', { name: 'Ver rutina de Doña Elvira' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Ver rutina de Luz María' })).toBeTruthy();
    const botones = screen.root
      .findAll(
        nodo => typeof nodo.type === 'string' && nodo.props.accessibilityRole === 'button',
      )
      .filter(boton => boton.props.accessibilityLabel !== 'Cerrar sesión');
    expect(botones).toHaveLength(2);
    // El cuidador NO administra nada (S7): ni «Crear perfil», ni el vacío del familiar.
    expect(screen.queryByRole('button', { name: 'Crear perfil' })).toBeNull();
    expect(screen.queryByText('Todavía no acompañás a nadie.')).toBeNull();
    expect(screen.queryByRole('header', { name: 'Mis familiares a cargo' })).toBeNull();
  });

  it('el toque en «Ver rutina» avisa con SU asignación', () => {
    const alVerRutinaAsignada = jest.fn();
    render(
      <PantallaPanelFamiliar
        {...propsConCuidador(
          { tipo: 'exito', seniors: [] },
          { tipo: 'exito', asignaciones: [ELVIRA] },
        )}
        alVerRutinaAsignada={alVerRutinaAsignada}
      />,
    );

    fireEvent.press(screen.getByRole('button', { name: 'Ver rutina de Doña Elvira' }));
    expect(alVerRutinaAsignada).toHaveBeenCalledTimes(1);
    expect(alVerRutinaAsignada).toHaveBeenCalledWith(ELVIRA);
  });

  it('sin la prop no promete la acción: el espacio cuidador se dibuja sin botones', () => {
    render(
      <PantallaPanelFamiliar
        {...propsConCuidador(
          { tipo: 'exito', seniors: [] },
          { tipo: 'exito', asignaciones: [ELVIRA] },
        )}
      />,
    );

    expect(screen.queryByRole('button', { name: /Ver rutina/ })).toBeNull();
    const botones = screen.root
      .findAll(
        nodo => typeof nodo.type === 'string' && nodo.props.accessibilityRole === 'button',
      )
      .filter(boton => boton.props.accessibilityLabel !== 'Cerrar sesión');
    expect(botones).toHaveLength(0);
  });

  it('los dos espacios conviven con SU encabezado cada uno (S1)', () => {
    render(
      <PantallaPanelFamiliar
        {...propsConCuidador(
          { tipo: 'exito', seniors: [PEDRO] },
          { tipo: 'exito', asignaciones: [ELVIRA] },
        )}
        alVerRutinaAsignada={jest.fn()}
      />,
    );

    expect(screen.getByRole('header', { name: 'Mis familiares a cargo' })).toBeTruthy();
    expect(screen.getByRole('header', { name: 'Personas a quienes cuido' })).toBeTruthy();
    expect(screen.getByText('Pedro Gómez')).toBeTruthy();
    expect(screen.getByText('Doña Elvira')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Ver la rutina de Pedro Gómez' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Ver rutina de Doña Elvira' })).toBeTruthy();
  });

  it('el vacío del espacio familiar se reserva para la cuenta sin asignaciones (S1)', () => {
    // Con el espacio cuidador VACÍO, el camino de «Crear perfil» sigue: regresión de HOY.
    render(
      <PantallaPanelFamiliar
        {...propsConCuidador(
          { tipo: 'exito', seniors: [] },
          { tipo: 'exito', asignaciones: [] },
        )}
      />,
    );

    expect(screen.getByRole('header', { name: 'Mis familiares a cargo' })).toBeTruthy();
    expect(screen.getByText('Todavía no acompañás a nadie.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Crear perfil' })).toBeTruthy();
    expect(screen.queryByRole('header', { name: 'Personas a quienes cuido' })).toBeNull();
  });

  it('el espacio cuidador vacío no se renderiza (S1)', () => {
    render(
      <PantallaPanelFamiliar
        {...propsConCuidador(
          { tipo: 'exito', seniors: [PEDRO] },
          { tipo: 'exito', asignaciones: [] },
        )}
      />,
    );

    expect(screen.getByText('Pedro Gómez')).toBeTruthy();
    expect(screen.queryByRole('header', { name: 'Personas a quienes cuido' })).toBeNull();
  });

  it('cada espacio carga por separado (S1)', () => {
    render(
      <PantallaPanelFamiliar
        {...propsConCuidador({ tipo: 'exito', seniors: [PEDRO] }, { tipo: 'cargando' })}
      />,
    );

    expect(screen.getByText('Buscando el espacio de cuidador...')).toBeTruthy();
    expect(screen.getByText('Pedro Gómez')).toBeTruthy();
  });

  it('el espacio cuidador falla por separado y SU salida es SU reintento (S1, RG-4)', () => {
    const props = propsConCuidador(
      { tipo: 'exito', seniors: [PEDRO] },
      { tipo: 'error', mensaje: 'sin conexión' },
    );
    render(<PantallaPanelFamiliar {...props} />);

    // El fallo del cuidador no borra el espacio familiar.
    expect(screen.getByText('Pedro Gómez')).toBeTruthy();
    expect(screen.getByText('sin conexión')).toBeTruthy();
    fireEvent.press(screen.getByRole('button', { name: 'Volver a intentar' }));
    expect(props.alReintentarCuidador).toHaveBeenCalledTimes(1);
    expect(props.alReintentar).not.toHaveBeenCalled();
  });

  it('la sesión vencida del espacio cuidador no dibuja nada (S12)', () => {
    const vista = render(
      <PantallaPanelFamiliar
        {...propsConCuidador(
          { tipo: 'exito', seniors: [PEDRO] },
          { tipo: 'sesionVencida' },
        )}
      />,
    );

    expect(vista.toJSON()).toBeNull();
  });
});

/**
 * T6: la entrada a la pantalla de asignaciones. El navegador la cablea para
 * abrir la administración del perfil; sin la prop el botón no existe.
 */
describe('la entrada a las asignaciones (T6, S4)', () => {
  it('con la prop, cada tarjeta del espacio FAMILIAR suma «Cuidadores»', () => {
    const alVerAsignaciones = jest.fn();
    render(
      <PantallaPanelFamiliar
        {...propsPor({ tipo: 'exito', seniors: [ROSA, PEDRO] })}
        alVerAsignaciones={alVerAsignaciones}
      />,
    );

    fireEvent.press(screen.getByRole('button', { name: 'Cuidadores de Rosa Pérez' }));
    expect(alVerAsignaciones).toHaveBeenCalledTimes(1);
    expect(alVerAsignaciones).toHaveBeenCalledWith({ id: ROSA.id, fullName: ROSA.fullName });
    fireEvent.press(screen.getByRole('button', { name: 'Cuidadores de Pedro Gómez' }));
    expect(alVerAsignaciones).toHaveBeenCalledWith({ id: PEDRO.id, fullName: PEDRO.fullName });
  });

  it('la tarjeta del espacio cuidador NO administra: sin «Cuidadores» ni «Crear perfil» (S7)', () => {
    render(
      <PantallaPanelFamiliar
        {...propsConCuidador(
          { tipo: 'exito', seniors: [] },
          { tipo: 'exito', asignaciones: [ELVIRA] },
        )}
        alVerRutinaAsignada={jest.fn()}
        alVerAsignaciones={jest.fn()}
      />,
    );

    expect(screen.queryByRole('button', { name: /Cuidadores/ })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Crear perfil' })).toBeNull();
  });

  it('sin la prop no existe: el panel no promete lo que no cablea', () => {
    render(<PantallaPanelFamiliar {...propsPor({ tipo: 'exito', seniors: [ROSA] })} />);

    expect(screen.queryByRole('button', { name: /Cuidadores/ })).toBeNull();
  });
});

/**
 * P20 · HU-021/HU-022: la entrada a la bitácora del día vive junto a la
 * entrada de la rutina: el toque avisa con ESE perfil y sin la prop nada se
 * dibuja — el panel no promete lo que no cablea.
 */
describe('la entrada a la bitácora (P20 · HU-021/HU-022)', () => {
  it('cada tarjeta ofrece la bitácora del perfil, y el toque avisa con ESE perfil', () => {
    const alVerBitacora = jest.fn();
    render(
      <PantallaPanelFamiliar
        {...propsPor({ tipo: 'exito', seniors: [ROSA] })}
        alVerBitacora={alVerBitacora}
      />,
    );

    fireEvent.press(screen.getByRole('button', { name: `Bitácora de ${ROSA.fullName}` }));

    expect(alVerBitacora).toHaveBeenCalledTimes(1);
    expect(alVerBitacora).toHaveBeenCalledWith(ROSA);
  });

  it('sin la prop no aparece ningún control de bitácora: el panel no promete lo que no cablea', () => {
    render(<PantallaPanelFamiliar {...propsPor({ tipo: 'exito', seniors: [ROSA] })} />);

    expect(screen.queryByRole('button', { name: /Bitácora/ })).toBeNull();
  });
});

describe('la entrada al centro de alertas (P22 · HU-026)', () => {
  it('cada tarjeta ofrece las alertas del perfil, y el toque avisa con ESE perfil', () => {
    const alAbrirAlertas = jest.fn();
    render(
      <PantallaPanelFamiliar
        {...propsPor({ tipo: 'exito', seniors: [ROSA] })}
        alAbrirAlertas={alAbrirAlertas}
      />,
    );

    fireEvent.press(screen.getByRole('button', { name: `Alertas de ${ROSA.fullName}` }));

    expect(alAbrirAlertas).toHaveBeenCalledTimes(1);
    expect(alAbrirAlertas).toHaveBeenCalledWith(ROSA);
  });

  it('sin la prop no aparece el control: el panel no promete lo que no cablea', () => {
    render(<PantallaPanelFamiliar {...propsPor({ tipo: 'exito', seniors: [ROSA] })} />);

    expect(screen.queryByRole('button', { name: /Alertas de/ })).toBeNull();
  });
});

/**
 * P24 · HU-028: la banda del aviso de desconexión del dispositivo (T1) vive
 * sobre la lista del panel, con el nombre y la hora de la zona del PERFIL.
 * La lista sigue ahí y sigue siendo usable (S3); sin la prop el panel no
 * dibuja nada del aviso.
 */
describe('la banda del aviso de desconexión (P24 · HU-028)', () => {
  it('la banda aparece sobre la lista, con el nombre del perfil (S1)', () => {
    render(<PantallaPanelFamiliar {...propsConAviso({ tipo: 'exito', seniors: [ROSA] })} />);

    expect(screen.getByText('Aviso de Rosa Pérez')).toBeTruthy();
    // S3: la lista sigue renderizada y usable debajo de la banda.
    expect(screen.getByText('Rosa Pérez')).toBeTruthy();
  });

  it('la banda queda ARRIBA de la lista (S3)', () => {
    render(<PantallaPanelFamiliar {...propsConAviso({ tipo: 'exito', seniors: [ROSA] })} />);

    const textos = textosDe(screen.root as unknown as Instancia).map(nodo =>
      String(nodo.props.children ?? ''),
    );
    expect(textos.indexOf('Aviso de Rosa Pérez')).toBeLessThan(textos.indexOf('Rosa Pérez'));
  });

  it('descartar avisa con el seniorId del aviso y el gancho decide', () => {
    const props = propsConAviso({ tipo: 'exito', seniors: [ROSA] });
    render(<PantallaPanelFamiliar {...props} />);

    fireEvent.press(screen.getByRole('button', { name: 'Descartar el aviso de Rosa Pérez' }));

    const alDescartar = props.avisoDesconexion?.alDescartar as jest.Mock;
    expect(alDescartar).toHaveBeenCalledWith('507f1f77bcf86cd799439011');
  });

  it('sin la prop no aparece nada del aviso: el panel no promete lo que no cablea', () => {
    render(<PantallaPanelFamiliar {...propsPor({ tipo: 'exito', seniors: [ROSA] })} />);

    expect(screen.queryByText(/Aviso de/)).toBeNull();
    expect(screen.queryByText(/tiempo real/)).toBeNull();
  });

  it('en carga y en error no hay banda: el aviso no ensucia el estado del contrato', () => {
    render(<PantallaPanelFamiliar {...propsConAviso({ tipo: 'cargando' })} />);
    expect(screen.queryByText(/Aviso de/)).toBeNull();

    render(<PantallaPanelFamiliar {...propsConAviso({ tipo: 'error', mensaje: 'sin conexión' })} />);
    expect(screen.queryByText(/Aviso de/)).toBeNull();
  });

  it('canal caído y sin avisos: se dice el canal y NO es un error del panel (S4)', () => {
    render(
      <PantallaPanelFamiliar
        {...propsConAviso({ tipo: 'exito', seniors: [ROSA] }, [])}
        avisoDesconexion={{ avisos: [], estadoCanal: 'sinCanal', alDescartar: jest.fn() }}
      />,
    );

    expect(
      screen.getByText('Sin conexión en tiempo real. La pantalla sigue consultando al servidor.'),
    ).toBeTruthy();
    // El panel sigue con SU contenido: la lista está y no hay salida de error.
    expect(screen.getByText('Rosa Pérez')).toBeTruthy();
    expect(screen.queryByText('Volver a intentar')).toBeNull();
  });
});

/**
 * T8/S3 del `odd/tasks/rol-cuidador.md`: el bloque GLOBAL de red de la
 * cuenta — el QR personal propio, el canje del QR de otro familiar y la
 * lista de cuidadores vinculados. Es de la CUENTA, no de una tarjeta:
 * sin las props el bloque no existe y el panel se comporta como hoy.
 */
describe('el bloque global de red de la cuenta (T8, S3)', () => {
  it('con las tres entradas cableadas aparecen y sin ellas no existen', () => {
    render(
      <PantallaPanelFamiliar
        {...propsPor({ tipo: 'exito', seniors: [ROSA] })}
        alVerMiQr={jest.fn()}
        alEscanearQrFamiliar={jest.fn()}
        alVerRedVinculada={jest.fn()}
      />,
    );

    expect(screen.getByRole('button', { name: 'Mi QR para vincular cuidadores' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Escanear el QR de un familiar' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Mis cuidadores vinculados' })).toBeTruthy();

    // Y sin las props, el bloque no existe: el panel es el de HOY.
    const limpia = render(<PantallaPanelFamiliar {...propsPor({ tipo: 'exito', seniors: [ROSA] })} />);
    expect(
      limpia.queryByRole('button', { name: 'Mi QR para vincular cuidadores' }),
    ).toBeNull();
    expect(
      limpia.queryByRole('button', { name: 'Escanear el QR de un familiar' }),
    ).toBeNull();
    expect(limpia.queryByRole('button', { name: 'Mis cuidadores vinculados' })).toBeNull();
  });

  it('cada entrada llama a SU salida', () => {
    const alVerMiQr = jest.fn();
    const alEscanearQrFamiliar = jest.fn();
    const alVerRedVinculada = jest.fn();
    render(
      <PantallaPanelFamiliar
        {...propsPor({ tipo: 'exito', seniors: [ROSA] })}
        alVerMiQr={alVerMiQr}
        alEscanearQrFamiliar={alEscanearQrFamiliar}
        alVerRedVinculada={alVerRedVinculada}
      />,
    );

    fireEvent.press(screen.getByRole('button', { name: 'Mi QR para vincular cuidadores' }));
    fireEvent.press(screen.getByRole('button', { name: 'Escanear el QR de un familiar' }));
    fireEvent.press(screen.getByRole('button', { name: 'Mis cuidadores vinculados' }));

    expect(alVerMiQr).toHaveBeenCalledTimes(1);
    expect(alEscanearQrFamiliar).toHaveBeenCalledTimes(1);
    expect(alVerRedVinculada).toHaveBeenCalledTimes(1);
  });
});

/**
 * P23 · HU-027: la entrada a la ubicación del día vive junto a las entradas
 * de la bitácora y de las alertas: el toque avisa con ESE perfil y sin la
 * prop nada se dibuja — el panel no promete lo que no cablea.
 */
describe('la entrada a la ubicación (P23 · HU-027)', () => {
  it('cada tarjeta ofrece la ubicación del perfil, y el toque avisa con ESE perfil', () => {
    const alVerUbicacion = jest.fn();
    render(
      <PantallaPanelFamiliar
        {...propsPor({ tipo: 'exito', seniors: [ROSA] })}
        alVerUbicacion={alVerUbicacion}
      />,
    );

    fireEvent.press(screen.getByRole('button', { name: `Ubicación de ${ROSA.fullName}` }));

    expect(alVerUbicacion).toHaveBeenCalledTimes(1);
    expect(alVerUbicacion).toHaveBeenCalledWith(ROSA);
  });

  it('sin la prop no aparece el control: el panel no promete lo que no cablea', () => {
    render(<PantallaPanelFamiliar {...propsPor({ tipo: 'exito', seniors: [ROSA] })} />);

    expect(screen.queryByRole('button', { name: /Ubicación de/ })).toBeNull();
  });
});
/**
 * Regresión de lo que NO se pidió cambiar (T6): con el espacio cuidador
 * cableado y vacío, el espacio familiar se comporta EXACTAMENTE como hoy —
 * misma lista, mismos botones por tarjeta, mismo «Crear perfil», mismo vacío.
 */
describe('regresión: el espacio familiar se comporta como HOY (T6)', () => {
  it('con el espacio cuidador vacío, lista, botones y «Crear perfil» no cambian', () => {
    const props = propsConCuidador(
      { tipo: 'exito', seniors: [ROSA] },
      { tipo: 'exito', asignaciones: [] },
    );
    props.alEmitirQr = jest.fn();
    props.alVerRed = jest.fn();
    props.alDesvincularDispositivo = jest.fn();
    render(<PantallaPanelFamiliar {...props} />);

    expect(screen.getByRole('header', { name: 'Mis familiares a cargo' })).toBeTruthy();
    expect(screen.getByText('Rosa Pérez')).toBeTruthy();
    expect(screen.getByText('Pendiente de vincular')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Actualizar Rosa Pérez' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Emitir el código QR de Rosa Pérez' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Red de cuidadores de Rosa Pérez' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Crear perfil' })).toBeTruthy();
    expect(screen.queryByRole('header', { name: 'Personas a quienes cuido' })).toBeNull();
  });
});
