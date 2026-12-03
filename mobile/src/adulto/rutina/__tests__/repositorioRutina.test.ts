import {
  crearRepositorioRutina,
  type RepositorioRutina,
  RespuestaFueraDeContrato,
} from '../datos/repositorioRutina';
import { clienteConGet, clienteConHttp } from './soporte';
import { actividadRutina, sobreRutina } from './fabricas';
import { ErrorDelContrato } from '../../../compartido/http/errores';

/** S1 / RG-5: el cliente no manda `?date`, no reordena y no adivina el día. */

function preparar(get: (url: string) => Promise<unknown>): {
  repositorio: RepositorioRutina;
  urlsPedidas: string[];
} {
  const { cliente, urlsPedidas } = clienteConGet(get);
  return { repositorio: crearRepositorioRutina(cliente, 'senior-9'), urlsPedidas };
}

describe('repositorioRutina · contrato de la rutina del día (S1, RG-5)', () => {
  it('pide la ruta del contrato sin `?date`: el día lo resuelve el servidor', async () => {
    const { repositorio, urlsPedidas } = preparar(async () => sobreRutina([]));

    await repositorio.obtenerDelDia();

    // Con la lista de URLs pedidas queda pinado que no viaja query de fecha.
    expect(urlsPedidas).toEqual(['/api/seniors/senior-9/activities']);
    expect(urlsPedidas[0]?.includes('?date')).toBe(false);
  });

  it('devuelve el sobre del servidor intacto, incluido el orden en que llegó', async () => {
    // El servidor manda por hora (RG-5); se va de tarde a temprano a propósito
    // para que cualquier reordenamiento del cliente se note.
    const sobre = sobreRutina([
      actividadRutina({ id: 'a-tarde', scheduledAt: '2024-03-15T23:00:00.000Z' }),
      actividadRutina({ id: 'a-temprano', scheduledAt: '2024-03-15T08:00:00.000Z' }),
      actividadRutina({ id: 'a-media', scheduledAt: '2024-03-15T15:00:00.000Z' }),
    ]);
    const { repositorio } = preparar(async () => sobre);

    const respuesta = await repositorio.obtenerDelDia();

    expect(respuesta).toEqual(sobre);
    expect(respuesta.activities.map(a => a.id)).toEqual(['a-tarde', 'a-temprano', 'a-media']);
  });

  describe('respuestas fuera del contrato', () => {
    const casos: Array<{ nombre: string; cuerpo: unknown }> = [
      { nombre: 'cuerpo nulo', cuerpo: null },
      { nombre: 'cuerpo texto', cuerpo: 'no soy un sobre' },
      { nombre: 'sin date', cuerpo: { activities: [] } },
      { nombre: 'date no es texto', cuerpo: { date: 20240315, activities: [] } },
      { nombre: 'activities no es arreglo', cuerpo: { date: '2024-03-15', activities: {} } },
      { nombre: 'sin activities', cuerpo: { date: '2024-03-15' } },
    ];

    for (const caso of casos) {
      it(`rechaza: ${caso.nombre}`, async () => {
        const { repositorio } = preparar(async () => caso.cuerpo);

        await expect(repositorio.obtenerDelDia()).rejects.toBeInstanceOf(
          RespuestaFueraDeContrato,
        );
      });
    }
  });

  describe('actividades que no cumplen el contrato', () => {
    it('descarta sólo las no conformes y conserva el orden de las que sí', async () => {
      const buena = actividadRutina({ id: 'buena' });
      const sinId = { ...buena, id: 7 } as unknown;
      const sinTimezone = {
        id: 'sin-timezone',
        title: 'x',
        scheduledAt: '2024-03-15T15:00:00.000Z',
        status: 'APPROVED',
        createdBy: 'c',
        createdAt: '2024-03-14T10:00:00.000Z',
        updatedAt: '2024-03-14T10:00:00.000Z',
      };
      const otraBuena = actividadRutina({ id: 'otra-buena' });
      const { repositorio } = preparar(async () => ({
        date: '2024-03-15',
        activities: [sinId, buena, sinTimezone, otraBuena],
      }));

      const respuesta = await repositorio.obtenerDelDia();

      expect(respuesta.date).toBe('2024-03-15');
      expect(respuesta.activities.map(a => a.id)).toEqual(['buena', 'otra-buena']);
    });
  });
});

describe('repositorioRutina · el sub-recurso de cumplimiento (S5, S6, S7)', () => {
  const ID = '6710f2a41b2c3d4e5f607182';
  const RUTA = `/api/seniors/senior-9/activities/${ID}/completion`;

  it('confirmar: PUT del sub-recurso y cuerpo exactamente `{}`, nunca completedAt ni status (S5)', async () => {
    const sobre = {
      activity: actividadRutina({ id: ID, completedAt: '2024-03-14T13:32:07.000Z' }),
    };
    const { cliente, metodos } = clienteConHttp({ put: async () => sobre });
    const repositorio = crearRepositorioRutina(cliente, 'senior-9');

    const actividad = await repositorio.confirmarCumplimiento(ID);

    expect(metodos).toEqual([{ metodo: 'put', url: RUTA, cuerpo: {} }]);
    expect(actividad.completedAt).toBe('2024-03-14T13:32:07.000Z');
  });

  it('deshacer: DELETE del mismo sub-recurso, y vuelve la ocurrencia sin marca (S5)', async () => {
    const sinMarca = actividadRutina({ id: ID });
    const { cliente, metodos } = clienteConHttp({ 'borrar': async () => ({ activity: sinMarca }) });
    const repositorio = crearRepositorioRutina(cliente, 'senior-9');

    const actividad = await repositorio.deshacerCumplimiento(ID);

    expect(metodos).toEqual([{ metodo: 'delete', url: RUTA }]);
    expect(actividad.completedAt).toBeUndefined();
  });

  it('las dos direcciones son idempotentes: repetir la llamada repite 200 sin inventar', async () => {
    // Confirmar lo confirmado responde 200 con la marca que ya estaba.
    const sobreConfirmado = {
      activity: actividadRutina({ id: ID, completedAt: '2024-03-14T13:32:07.000Z' }),
    };
    let veces = 0;
    const { cliente, metodos } = clienteConHttp({
      put: async () => {
        veces += 1;
        return sobreConfirmado;
      },
    });
    const repositorio = crearRepositorioRutina(cliente, 'senior-9');

    const primera = await repositorio.confirmarCumplimiento(ID);
    const segunda = await repositorio.confirmarCumplimiento(ID);

    expect(metodos).toHaveLength(2);
    expect(veces).toBe(2);
    expect(segunda.completedAt).toBe(primera.completedAt);
  });

  it('un completedAt que no es texto sale rechazado y sin escribir nada (S7)', async () => {
    const { cliente } = clienteConHttp({
      put: async () => ({ activity: actividadRutina({ id: ID, completedAt: 7 as unknown as string }) }),
    });
    const repositorio = crearRepositorioRutina(cliente, 'senior-9');

    await expect(repositorio.confirmarCumplimiento(ID)).rejects.toBeInstanceOf(
      RespuestaFueraDeContrato,
    );
  });

  describe('sobre del write fuera del contrato', () => {
    const casos: Array<{ nombre: string; cuerpo: unknown }> = [
      { nombre: 'cuerpo nulo', cuerpo: null },
      { nombre: 'sin sobre de actividad', cuerpo: { activities: [] } },
      { nombre: 'activity no es objeto', cuerpo: { activity: 'no' } },
      { nombre: 'activity sin campos de la ocurrencia', cuerpo: { activity: { id: ID } } },
    ];

    for (const caso of casos) {
      it(`rechaza confirmar: ${caso.nombre}`, async () => {
        const { cliente } = clienteConHttp({ put: async () => caso.cuerpo });
        const repositorio = crearRepositorioRutina(cliente, 'senior-9');

        await expect(repositorio.confirmarCumplimiento(ID)).rejects.toBeInstanceOf(
          RespuestaFueraDeContrato,
        );
      });

      it(`rechaza deshacer: ${caso.nombre}`, async () => {
        const { cliente } = clienteConHttp({ 'borrar': async () => caso.cuerpo });
        const repositorio = crearRepositorioRutina(cliente, 'senior-9');

        await expect(repositorio.deshacerCumplimiento(ID)).rejects.toBeInstanceOf(
          RespuestaFueraDeContrato,
        );
      });
    }
  });

  it('un rechazo del contrato se propaga tal cual, con su código e idioma del servidor (S6)', async () => {
    const rechazo = new ErrorDelContrato(409, {
      error: { code: 'ACTIVITY_NOT_APPROVED', message: 'La actividad no está aprobada.' },
    });
    const { cliente } = clienteConHttp({
      put: async () => {
        throw rechazo;
      },
    });
    const repositorio = crearRepositorioRutina(cliente, 'senior-9');

    // El repositorio no traduce ni reintenta: la frase la decide quien dibuja.
    await expect(repositorio.confirmarCumplimiento(ID)).rejects.toBe(rechazo);
  });
});
