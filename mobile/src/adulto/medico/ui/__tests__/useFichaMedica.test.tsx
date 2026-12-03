import { act, renderHook } from '@testing-library/react-native';
import { ErrorDelContrato, ErrorSinConexion } from '../../../../compartido/http/errores';
import type { CopiaFichaMedica } from '../../datos/almacenFicha';
import type { PuertoFichaMedica } from '../../datos/repositorioFichaMedica';
import type { FichaMedica } from '../../dominio/fichaMedica';
import { useFichaMedica, type EstadoFicha } from '../useFichaMedica';

/**
 * P15 S4/S5: el gancho de la tarjeta. La lectura arranca de lo guardado,
 * revalida contra la red y —sólo con red— actualiza la bóveda. Un 404/401
 * sale como error del contrato, nunca como ficha vacía (S5); sin red prima
 * la copia, etiquetada como guardada (S4). Y el 401/404 de una desvinculación
 * real (unlink de servidor) mata la copia ANTES de mostrar el error (F2):
 * la ficha no queda disponible «offline» de un token que ya murió.
 */

const FICHA = {
  bloodType: 'O+',
  allergies: ['penicilina'],
  conditions: ['hipertensión'],
  medications: ['losartán'],
  emergencyContact: { fullName: 'Ana Pérez', phone: '+573001234567' },
};

function conFicha(parcial: Partial<FichaMedica> = {}): FichaMedica {
  return { ...FICHA, ...parcial };
}

interface Pendiente {
  resolver: (ficha: FichaMedica) => void;
  rechazar: (error: unknown) => void;
}

function puertoPendiente(): { puerto: PuertoFichaMedica; pendientes: Pendiente[] } {
  const pendientes: Pendiente[] = [];
  const puerto: PuertoFichaMedica = {
    leer: () =>
      new Promise<FichaMedica>((resolver, rechazar) => {
        pendientes.push({ resolver, rechazar });
      }),
  };
  return { puerto, pendientes };
}

function copiaDeMemoria(inicial: FichaMedica | null) {
  let guardada: FichaMedica | null = inicial;
  const guardadas: FichaMedica[] = [];
  const copia: CopiaFichaMedica = {
    guardar: async ficha => {
      guardadas.push(ficha);
      guardada = ficha;
    },
    leer: async () => guardada,
    borrar: async () => {
      const había = guardada !== null;
      guardada = null;
      return había;
    },
  };
  return { copia, guardadas, leerCopia: () => guardada };
}

function copiaDeBovedaRota(): CopiaFichaMedica {
  return {
    guardar: async () => {
      throw new Error('la bóveda rechazó el guardado');
    },
    leer: async () => null,
    borrar: async () => false,
  };
}

function deFicha(estado: EstadoFicha): Extract<EstadoFicha, { tipo: 'ficha' }> {
  if (estado.tipo !== 'ficha') {
    throw new Error(`se esperaba ficha y hay ${estado.tipo}`);
  }
  return estado;
}

function deError(estado: EstadoFicha): {
  tipo: 'error';
  frase: string;
  salida: 'reintentar' | 'volver';
} {
  if (estado.tipo !== 'error') {
    throw new Error(`se esperaba error y hay ${estado.tipo}`);
  }
  return estado;
}

describe('useFichaMedica · la bóveda que se niega a LEER no congela la tarjeta (F3)', () => {
  it('la lectura de la copia que falla vale "sin copia": sigue la red y sale error con salida', async () => {
    const puerto = puertoPendiente();
    const copiaMuda: CopiaFichaMedica = {
      guardar: async () => undefined,
      leer: async () => {
        throw new Error('el Keystore rechazó la lectura (el bloqueo de pantalla cambió)');
      },
      borrar: async () => false,
    };
    const { result } = renderHook(() => useFichaMedica({ ficha: puerto.puerto, copia: copiaMuda }));

    await act(async () => {});
    await act(async () => {
      puerto.pendientes[0]?.rechazar(new ErrorSinConexion());
    });

    // NUNCA queda colgada en «Cargando»: sin lectura de bóveda, la tarjeta
    // sigue su camino a la red y el error visible es la única verdad (S5).
    const estado = deError(result.current.estado);
    expect(estado.frase).toBe('Sin conexión.');
    expect(estado.salida).toBe('reintentar');
  });

  it('y si la red contesta, la ficha fresca entra igual con la bóveda muda', async () => {
    const puerto = puertoPendiente();
    const copiaMuda: CopiaFichaMedica = {
      guardar: async () => {
        throw new Error('«no hay bóveda»');
      },
      leer: async () => {
        throw new Error('el Keystore rechazó la lectura');
      },
      borrar: async () => false,
    };
    const { result } = renderHook(() => useFichaMedica({ ficha: puerto.puerto, copia: copiaMuda }));

    await act(async () => {});
    await act(async () => {
      puerto.pendientes[0]?.resolver(conFicha());
    });

    expect(deFicha(result.current.estado).guardada).toBe(false);
  });
});

describe('useFichaMedica · al montar: primero lo guardado, luego la red (S4)', () => {
  it('sin copia empieza en cargando y nada más', () => {
    const { puerto } = puertoPendiente();
    const { copia } = copiaDeMemoria(null);
    const { result } = renderHook(() => useFichaMedica({ ficha: puerto, copia }));

    expect(result.current.estado).toEqual({ tipo: 'cargando' });
  });

  it('con copia la tarjeta entra YA, etiquetada como guardada, mientras la red corre', async () => {
    const puerto = puertoPendiente();
    const { copia, guardadas } = copiaDeMemoria(conFicha());
    const { result } = renderHook(() =>
      useFichaMedica({ ficha: puerto.puerto, copia }),
    );

    await act(async () => {});

    expect(deFicha(result.current.estado).guardada).toBe(true);
    // Aún no ninguna escritura: la copia se refresca sólo con la red viva.
    expect(guardadas).toHaveLength(0);

    await act(async () => {
      puerto.pendientes[0]?.resolver(conFicha());
    });
    expect(deFicha(result.current.estado).guardada).toBe(false);
    expect(result.current.estado).toEqual({
      tipo: 'ficha',
      ficha: conFicha(),
      guardada: false,
    });
  });
});

describe('useFichaMedica · el éxito de la red manda (S4)', () => {
  it('la lectura fresca reemplaza lo guardado y refresca la copia', async () => {
    const puerto = puertoPendiente();
    const fresca = conFicha({ bloodType: 'A-' });
    const { copia, guardadas } = copiaDeMemoria(conFicha());
    const { result } = renderHook(() =>
      useFichaMedica({ ficha: puerto.puerto, copia }),
    );

    await act(async () => {});
    await act(async () => {
      puerto.pendientes[0]?.resolver(fresca);
    });

    const estado = deFicha(result.current.estado);
    expect(estado.ficha).toBe(fresca);
    expect(estado.guardada).toBe(false);
    // La bóveda recibió EXACTAMENTE la ficha del contrato (S4).
    expect(guardadas).toEqual([fresca]);
  });

  it('un refresco de red legible aunque la bóveda falle al guardar', async () => {
    const puerto = puertoPendiente();
    const { result } = renderHook(() =>
      useFichaMedica({ ficha: puerto.puerto, copia: copiaDeBovedaRota() }),
    );

    await act(async () => {});
    await act(async () => {
      puerto.pendientes[0]?.resolver(conFicha());
    });

    expect(deFicha(result.current.estado).guardada).toBe(false);
  });
});

describe('useFichaMedica · sin red la copia manda, y sin copia hay error con salida (S4, S5)', () => {
  it('sin conexión y CON copia: la guardada se queda, sin error de mentira', async () => {
    const puerto = puertoPendiente();
    const guardada = conFicha();
    const { copia } = copiaDeMemoria(guardada);
    const { result } = renderHook(() =>
      useFichaMedica({ ficha: puerto.puerto, copia }),
    );

    await act(async () => {});
    await act(async () => {
      puerto.pendientes[0]?.rechazar(new ErrorSinConexion());
    });

    const estado = deFicha(result.current.estado);
    expect(estado.guardada).toBe(true);
    expect(estado.ficha).toBe(guardada);
  });

  it('sin conexión y SIN copia: error con UNA salida: reintentar', async () => {
    const puerto = puertoPendiente();
    const { copia } = copiaDeMemoria(null);
    const { result } = renderHook(() =>
      useFichaMedica({ ficha: puerto.puerto, copia }),
    );

    await act(async () => {});
    await act(async () => {
      puerto.pendientes[0]?.rechazar(new ErrorSinConexion());
    });

    const estado = deError(result.current.estado);
    // La frase del cliente es del texto de red; sin sobre del contrato
    // acá no se inventa otro mensaje (RG-2).
    expect(estado.frase).toBe('Sin conexión.');
    expect(estado.salida).toBe('reintentar');
  });
});

describe('useFichaMedica · los del sobre del contrato, texto exacto y única salida (S5)', () => {
  it('un 404 SENIOR_NOT_FOUND es error con la frase del contrato y VOLVER — jamás ficha vacía', async () => {
    const puerto = puertoPendiente();
    const { copia } = copiaDeMemoria(conFicha());
    const { result } = renderHook(() =>
      useFichaMedica({ ficha: puerto.puerto, copia }),
    );

    await act(async () => {});
    await act(async () => {
      puerto.pendientes[0]?.rechazar(
        new ErrorDelContrato(404, {
          error: { code: 'SENIOR_NOT_FOUND', message: 'No encontramos ese perfil' },
        }),
      );
    });

    const estado = deError(result.current.estado);
    expect(estado.frase).toBe('No encontramos ese perfil');
    expect(estado.salida).toBe('volver');

    // Con copia también es error: S5 rige sobre lo cacheado — una tarjeta
    // «vacía» por revocación sería peor.
    expect(result.current.estado.tipo).toBe('error');
  });

  it('un 401 UNAUTHORIZED dice lo que el contrato manda y la salida es volver', async () => {
    const puerto = puertoPendiente();
    const { copia } = copiaDeMemoria(null);
    const { result } = renderHook(() =>
      useFichaMedica({ ficha: puerto.puerto, copia }),
    );

    await act(async () => {});
    await act(async () => {
      puerto.pendientes[0]?.rechazar(
        new ErrorDelContrato(401, {
          error: { code: 'UNAUTHORIZED', message: 'La sesión no es válida' },
        }),
      );
    });

    const estado = deError(result.current.estado);
    expect(estado.frase).toBe('La sesión no es válida');
    expect(estado.salida).toBe('volver');
  });

  it('otro código del sobre es frase del contrato con salida reintentar', async () => {
    const puerto = puertoPendiente();
    const { copia } = copiaDeMemoria(null);
    const { result } = renderHook(() =>
      useFichaMedica({ ficha: puerto.puerto, copia }),
    );

    await act(async () => {});
    await act(async () => {
      puerto.pendientes[0]?.rechazar(
        new ErrorDelContrato(500, {
          error: { code: 'INTERNAL_ERROR', message: 'Error del servidor' },
        }),
      );
    });

    const estado = deError(result.current.estado);
    expect(estado.frase).toBe('Error del servidor');
    expect(estado.salida).toBe('reintentar');
  });

  /**
   * F2 · la desvinculación REAL es de servidor: `DELETE /api/seniors/:id/device`
   * sube la versión de sesión, el JWT del teléfono muere y la app lo descubre
   * por un 401. Ese 401 no rompe el par local (el retiro del par de sesión es
   * de P16, PENDIENTE), así que la copia de la ficha quedaría disponible
   * «offline» para siempre: se borra la copia ANTES de mostrar el error.
   */
  it('un 401 UNAUTHORIZED borra la copia de la bóveda ANTES de mostrar el error (F2)', async () => {
    const puerto = puertoPendiente();
    const { copia, leerCopia } = copiaDeMemoria(conFicha());
    const espiarBorrar = jest.spyOn(copia, 'borrar');
    const { result } = renderHook(() => useFichaMedica({ ficha: puerto.puerto, copia }));

    await act(async () => {});
    await act(async () => {
      puerto.pendientes[0]?.rechazar(
        new ErrorDelContrato(401, {
          error: { code: 'UNAUTHORIZED', message: 'La sesión no es válida' },
        }),
      );
    });

    expect(espiarBorrar).toHaveBeenCalledTimes(1);
    expect(await leerCopia()).toBeNull();
    const estado = deError(result.current.estado);
    expect(estado.frase).toBe('La sesión no es válida');
    expect(result.current.estado.tipo).toBe('error');
  });

  it('un 404 SENIOR_NOT_FOUND también borra la copia antes del error (F2)', async () => {
    const puerto = puertoPendiente();
    const { copia, leerCopia } = copiaDeMemoria(conFicha());
    const espiarBorrar = jest.spyOn(copia, 'borrar');
    const { result } = renderHook(() => useFichaMedica({ ficha: puerto.puerto, copia }));

    await act(async () => {});
    await act(async () => {
      puerto.pendientes[0]?.rechazar(
        new ErrorDelContrato(404, {
          error: { code: 'SENIOR_NOT_FOUND', message: 'No encontramos ese perfil' },
        }),
      );
    });

    expect(espiarBorrar).toHaveBeenCalledTimes(1);
    expect(await leerCopia()).toBeNull();
    expect(result.current.estado.tipo).toBe('error');
  });

  it('un sin conexión NO toca la copia: la ficha guardada sigue viva (S4)', async () => {
    const puerto = puertoPendiente();
    const { copia, leerCopia } = copiaDeMemoria(conFicha());
    const espiarBorrar = jest.spyOn(copia, 'borrar');
    const { result } = renderHook(() => useFichaMedica({ ficha: puerto.puerto, copia }));

    await act(async () => {});
    await act(async () => {
      puerto.pendientes[0]?.rechazar(new ErrorSinConexion());
    });

    expect(espiarBorrar).not.toHaveBeenCalled();
    expect(await leerCopia()).not.toBeNull();
    expect(deFicha(result.current.estado).guardada).toBe(true);
  });

  it('una bóveda que se niega a borrar no cuelga ni sepulta el error (S5)', async () => {
    const puerto = puertoPendiente();
    const copiaRota = copiaDeBovedaRota();
    const { result } = renderHook(() =>
      useFichaMedica({ ficha: puerto.puerto, copia: copiaRota }),
    );

    await act(async () => {});
    await act(async () => {
      puerto.pendientes[0]?.rechazar(
        new ErrorDelContrato(401, {
          error: { code: 'UNAUTHORIZED', message: 'La sesión no es válida' },
        }),
      );
    });

    expect(deError(result.current.estado).frase).toBe('La sesión no es válida');
  });
});

describe('useFichaMedica · reintentar es la única salida de red (RG-4)', () => {
  it('tras un sin conexión, reintentar lee de nuevo la red y resuelve ficha', async () => {
    const puerto = puertoPendiente();
    const { copia } = copiaDeMemoria(null);
    const { result } = renderHook(() =>
      useFichaMedica({ ficha: puerto.puerto, copia }),
    );

    await act(async () => {});
    await act(async () => {
      puerto.pendientes[0]?.rechazar(new ErrorSinConexion());
    });
    expect(deError(result.current.estado).salida).toBe('reintentar');

    await act(async () => {
      result.current.reintentar();
    });
    expect(result.current.estado.tipo).toBe('cargando');

    await act(async () => {
      puerto.pendientes[1]?.resolver(conFicha());
    });
    expect(deFicha(result.current.estado).guardada).toBe(false);
  });

  it('una segunda lectura fallida reabre el error con la misma salida', async () => {
    const puerto = puertoPendiente();
    const { copia } = copiaDeMemoria(null);
    const { result } = renderHook(() =>
      useFichaMedica({ ficha: puerto.puerto, copia }),
    );

    await act(async () => {});
    await act(async () => {
      puerto.pendientes[0]?.rechazar(new ErrorSinConexion());
    });
    await act(async () => {
      result.current.reintentar();
    });
    await act(async () => {
      puerto.pendientes[1]?.rechazar(new ErrorSinConexion());
    });

    expect(deError(result.current.estado).salida).toBe('reintentar');
  });
});
