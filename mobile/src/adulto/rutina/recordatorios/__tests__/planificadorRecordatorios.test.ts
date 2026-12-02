import { actividadRutina, sobreRutina } from '../../__tests__/fabricas';
import { planificarRecordatorios } from '../planificadorRecordatorios';

/** S4 / RF-11.3: recordatorio a la hora exacta y segundo aviso a los 10 min. */

const AHORA = Date.parse('2024-03-15T15:00:00.000Z');

function momento(iso: string): number {
  return Date.parse(iso);
}

describe('planificadorRecordatorios · qué se programa (S4, RF-11.3)', () => {
  it('programa el primer aviso a la hora exacta de la actividad', () => {
    const recordatorios = planificarRecordatorios({
      actividades: sobreRutina([
        actividadRutina({ id: 'act-1', scheduledAt: '2024-03-15T16:00:00.000Z' }),
      ]).activities,
      ahora: AHORA,
      cumplidas: new Set(),
    });

    expect(recordatorios[0]).toMatchObject({
      actividadId: 'act-1',
      tipo: 'HORA',
      momento: momento('2024-03-15T16:00:00.000Z'),
    });
  });

  it('programa el segundo aviso a los 10 minutos de la hora, nunca antes', () => {
    const recordatorios = planificarRecordatorios({
      actividades: sobreRutina([
        actividadRutina({ id: 'act-1', scheduledAt: '2024-03-15T16:00:00.000Z' }),
      ]).activities,
      ahora: AHORA,
      cumplidas: new Set(),
    });

    expect(recordatorios).toHaveLength(2);
    expect(recordatorios[1]).toMatchObject({
      actividadId: 'act-1',
      tipo: 'DIEZ_MINUTOS',
      momento: momento('2024-03-15T16:10:00.000Z'),
    });
  });

  it('cada recordatorio trae una sola frase corta de pantalla (RG-1)', () => {
    const recordatorios = planificarRecordatorios({
      actividades: sobreRutina([
        actividadRutina({ id: 'act-1', title: 'Caminar 20 min', scheduledAt: '2024-03-15T16:00:00.000Z' }),
      ]).activities,
      ahora: AHORA,
      cumplidas: new Set(),
    });

    for (const recordatorio of recordatorios) {
      expect(recordatorio.solicitud.title).toBe('Caminar 20 min');
      // Frases ≤ 8 palabras, español neutro.
      expect(recordatorio.solicitud.body).toBe(
        recordatorio.tipo === 'HORA' ? 'Es hora de esta actividad.' : 'Aún queda pendiente. ¿La haces ahora?',
      );
    }
  });

  it('salta lo que no sea APPROVED: ni primer aviso ni segundo', () => {
    const recordatorios = planificarRecordatorios({
      actividades: sobreRutina([
        actividadRutina({ id: 'pendiente', status: 'PENDING_APPROVAL', scheduledAt: '2024-03-15T16:00:00.000Z' }),
        actividadRutina({ id: 'rechazada', status: 'REJECTED', scheduledAt: '2024-03-15T17:00:00.000Z' }),
      ]).activities,
      ahora: AHORA,
      cumplidas: new Set(),
    });

    expect(recordatorios).toEqual([]);
  });

  it('salta la actividad que ya pasó, incluso a la tarde', () => {
    const recordatorios = planificarRecordatorios({
      actividades: sobreRutina([
        actividadRutina({ id: 'pasada', scheduledAt: '2024-03-15T14:00:00.000Z' }),
        actividadRutina({ id: 'viva', scheduledAt: '2024-03-15T18:00:00.000Z' }),
      ]).activities,
      ahora: AHORA,
      cumplidas: new Set(),
    });

    expect(recordatorios.map(r => r.actividadId)).toEqual(['viva', 'viva']);
  });

  it('la hora que cae justo ahora ya pasó: se programa para después, no para ya', () => {
    // Regla declarada: `scheduledAt <= ahora` es pasado; una alarma para el
    // instante actual no le sirve al adulto mayor, porque sonó igual de tarde.
    const recordatorios = planificarRecordatorios({
      actividades: sobreRutina([
        actividadRutina({ id: 'justa', scheduledAt: '2024-03-15T15:00:00.000Z' }),
      ]).activities,
      ahora: AHORA,
      cumplidas: new Set(),
    });

    expect(recordatorios).toEqual([]);
  });

  it('una actividad marcada cumplida localmente no recibe ninguno de los dos avisos', () => {
    // Regla declarada: la marca local (P12) ya es «hice esa». Hoy no hay backend
    // (deuda R4-1), así que la primera palabra es la copia local: no se avisa
    // hora ni segundo aviso de algo que el adulto ya marcó como completada.
    const recordatorios = planificarRecordatorios({
      actividades: sobreRutina([
        actividadRutina({ id: 'act-1', scheduledAt: '2024-03-15T16:00:00.000Z' }),
      ]).activities,
      ahora: AHORA,
      cumplidas: new Set(['act-1']),
    });

    expect(recordatorios).toEqual([]);
  });

  it('devuelve el día vacío sin recordatorios', () => {
    const recordatorios = planificarRecordatorios({
      actividades: sobreRutina([]).activities,
      ahora: AHORA,
      cumplidas: new Set(),
    });

    expect(recordatorios).toEqual([]);
  });
});

describe('planificadorRecordatorios · orden (RF-11.3)', () => {
  it('ordena por hora, independiente del orden del servidor, y pone primero el aviso de hora', () => {
    const recordatorios = planificarRecordatorios({
      actividades: sobreRutina([
        actividadRutina({ id: 'tarde', title: 'Jugar cartas', scheduledAt: '2024-03-15T18:00:00.000Z' }),
        actividadRutina({ id: 'temprano', title: 'Caminar 20 min', scheduledAt: '2024-03-15T15:30:00.000Z' }),
        actividadRutina({ id: 'media', title: 'Tomar vitamina', scheduledAt: '2024-03-15T16:00:00.000Z' }),
      ]).activities,
      ahora: AHORA,
      cumplidas: new Set(),
    });

    expect(recordatorios.map(r => `${r.actividadId}/${r.tipo}`)).toEqual([
      'temprano/HORA',
      'temprano/DIEZ_MINUTOS',
      'media/HORA',
      'media/DIEZ_MINUTOS',
      'tarde/HORA',
      'tarde/DIEZ_MINUTOS',
    ]);
  });

  it('a misma hora, el desempate es por id: siempre lo mismo', () => {
    const ciudades = ['a-media', 'b-media'];
    const recordatorios = planificarRecordatorios({
      actividades: sobreRutina([
        actividadRutina({ id: 'b-media', title: 'Jugar cartas', scheduledAt: '2024-03-15T16:00:00.000Z' }),
        actividadRutina({ id: 'a-media', title: 'Caminar 20 min', scheduledAt: '2024-03-15T16:00:00.000Z' }),
      ]).activities,
      ahora: AHORA,
      cumplidas: new Set(),
    });

    expect(recordatorios[0]?.actividadId).toBe(ciudades[0]);
    expect(recordatorios[2]?.actividadId).toBe(ciudades[0]);
    expect(recordatorios[1]?.actividadId).toBe(ciudades[1]);
  });
});
