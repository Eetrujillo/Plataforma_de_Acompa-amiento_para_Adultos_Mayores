import type { ColorHex } from '../../tema';
import { colores, cumpleAA } from '../../tema';
import type { Actividad } from '../dominio/Actividad';
import { actividadRutina } from './fabricas';
import {
  CUMPLIMIENTO_DISPONIBLE,
  PORTADORES,
  estadoVisible,
} from '../dominio/estadoActividad';

/** S3 y S7: los tres estados, ahora todos alcanzables con la verdad del servidor. */

const AHORA = Date.parse('2024-03-15T15:00:00.000Z');

describe('estadoVisible · qué estado ve el adulto mayor (S3)', () => {

  function entrar(parcial: Partial<Actividad> & { scheduledAt: string }): Parameters<typeof estadoVisible>[0] {
    return {
      actividad: actividadRutina(parcial as Partial<Actividad>),
      ahora: AHORA,
      marcadaCumplida: false,
    };
  }

  it('APPROVED con hora futura es PARA_HOY (Pendiente)', () => {
    const estado = estadoVisible(
      entrar({ scheduledAt: '2024-03-15T15:30:00.000Z' }),
    );

    expect(estado).toBe('PARA_HOY');
    expect(PORTADORES.PARA_HOY.etiqueta).toBe('Pendiente');
  });

  it('APPROVED con hora ya pasada es VENCIDA (Vencida)', () => {
    const estado = estadoVisible(
      entrar({ scheduledAt: '2024-03-15T14:45:00.000Z' }),
    );

    expect(estado).toBe('VENCIDA');
    expect(PORTADORES.VENCIDA.etiqueta).toBe('Vencida');
  });

  it('la hora exacta de la habilidad cuenta como VENCIDA, no como Pendiente', () => {
    const estado = estadoVisible(
      entrar({ scheduledAt: '2024-03-15T15:00:00.000Z' }),
    );

    expect(estado).toBe('VENCIDA');
  });

  it('un status que no es APPROVED no se dibuja: null, no un estado mentiroso', () => {
    for (const status of ['PENDING_APPROVAL', 'REJECTED'] as const) {
      expect(
        estadoVisible(entrar({ status, scheduledAt: '2024-03-15T15:30:00.000Z' })),
      ).toBeNull();
    }
  });

  it('un scheduledAt que no se puede parsear es null, no PARA_HOY ni VENCIDA', () => {
    expect(
      estadoVisible(entrar({ scheduledAt: 'no es una fecha' })),
    ).toBeNull();
  });
});

describe('cumplimiento · CUMPLIDA es alcanzable (S3, S7, RF-11.2)', () => {
  it('CUMPLIMIENTO_DISPONIBLE pasó a true: el contrato ya porta completedAt', () => {
    expect(CUMPLIMIENTO_DISPONIBLE).toBe(true);
  });

  it('APPROVED con completedAt del servidor es CUMPLIDA, pasado lo que diga su hora', () => {
    for (const scheduledAt of [
      '2024-03-15T15:30:00.000Z',
      '2024-03-15T14:00:00.000Z',
    ]) {
      const estado = estadoVisible({
        actividad: actividadRutina({
          scheduledAt,
          completedAt: '2024-03-15T15:32:07.000Z',
        }),
        ahora: AHORA,
        marcadaCumplida: undefined, // sin toque en vuelo: la verdad es del server
      });
      expect(estado).toBe('CUMPLIDA');
    }
  });

  it('la marca optimista en memoria también alcanza CUMPLIDA antes de la respuesta (S1)', () => {
    const estado = estadoVisible({
      actividad: actividadRutina({ scheduledAt: '2024-03-15T15:30:00.000Z' }),
      ahora: AHORA,
      marcadaCumplida: true,
    });

    expect(estado).toBe('CUMPLIDA');
  });

  it('sin completedAt del servidor ni marca optimista, no hay CUMPLIDA (S7: la verdad es del servidor)', () => {
    for (const scheduledAt of [
      '2024-03-15T15:30:00.000Z',
      '2024-03-15T14:00:00.000Z',
    ]) {
      const estado = estadoVisible({
        actividad: actividadRutina({ scheduledAt }),
        ahora: AHORA,
        marcadaCumplida: false,
      });
      expect(['PARA_HOY', 'VENCIDA']).toContain(estado);
      expect(estado).not.toBe('CUMPLIDA');
    }
  });

  it('la sobreescritura falsa del deshacer tapa la marca del servidor mientras el DELETE vuela (S1, S9)', () => {
    const estado = estadoVisible({
      actividad: actividadRutina({
        scheduledAt: '2024-03-15T14:00:00.000Z',
        completedAt: '2024-03-15T15:32:07.000Z',
      }),
      ahora: AHORA,
      marcadaCumplida: false,
    });

    expect(estado).toBe('VENCIDA');
  });

  it('un completedAt que no puede ser fecha marca CUMPLIDA igual: el cliente no lo interpreta', () => {
    // El valor lo selló el servidor; el cliente no valida su contenido.
    const estado = estadoVisible({
      actividad: actividadRutina({ completedAt: 'no es una fecha' }),
      ahora: AHORA,
      marcadaCumplida: undefined,
    });
    expect(estado).toBe('CUMPLIDA');
  });

  it('los portadores de CUMPLIDA existen y existen iguales: la etiqueta, la forma y el color', () => {
    expect(PORTADORES.CUMPLIDA).toEqual({
      etiqueta: 'Completada',
      forma: 'circuloSolido',
      colorTexto: colores.exito,
      colorIcono: colores.exito,
      colorFondo: colores.exitoFondo,
    });
  });
});

describe('PORTADORES · SN-4: no se distingue sólo por color', () => {
  it('los tres estados tienen etiqueta distinta, forma distinta y colores distintos', () => {
    const estados = ['PARA_HOY', 'CUMPLIDA', 'VENCIDA'] as const;

    // La etiqueta es lo que se lee.
    expect(new Set(estados.map(e => PORTADORES[e].etiqueta)).size).toBe(3);
    // La forma es lo que se ve sin leer.
    expect(new Set(estados.map(e => PORTADORES[e].forma)).size).toBe(3);
    // El par color-texto + icono + fondo también cambia entre estados; el
    // color no queda como único portador, es refuerzo.
    const pares = (e: (typeof estados)[number]): string =>
      `${PORTADORES[e].colorTexto}|${PORTADORES[e].colorIcono}|${PORTADORES[e].colorFondo}`;
    expect(new Set(estados.map(pares)).size).toBe(3);
  });

  it('el color sólo refuerza: la etiqueta y la forma no dependen de él', () => {
    const estados = {
      paraHoy: PORTADORES.PARA_HOY,
      cumplida: PORTADORES.CUMPLIDA,
      vencida: PORTADORES.VENCIDA,
    };

    for (const a of Object.values(estados)) {
      for (const b of Object.values(estados)) {
        if (a === b) continue;
        // Si el color fuera el único portador, dos estados con la misma
        // silueta se confundirían: acá nunca comparten las dos a la vez.
        expect(
          a.forma === b.forma && a.etiqueta === b.etiqueta,
        ).toBe(false);
      }
    }
  });

  it('los pares texto/fondo de los tres portadores cumplen AA 4,5:1 medido', () => {
    const pares: Array<[ColorHex, ColorHex]> = (
      ['PARA_HOY', 'CUMPLIDA', 'VENCIDA'] as const
    ).map(e => [PORTADORES[e].colorFondo, PORTADORES[e].colorTexto]);

    for (const [fondo, texto] of pares) {
      expect(cumpleAA(fondo, texto, false)).toBe(true);
    }
  });
});
