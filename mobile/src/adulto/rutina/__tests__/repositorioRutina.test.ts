import {
  crearRepositorioRutina,
  type RepositorioRutina,
  RespuestaFueraDeContrato,
} from '../datos/repositorioRutina';
import { clienteConGet } from './soporte';
import { actividadRutina, sobreRutina } from './fabricas';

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
