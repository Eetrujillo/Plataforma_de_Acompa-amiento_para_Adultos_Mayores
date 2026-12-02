import type { ColorHex } from '../../tema';
import { colores, cumpleAA } from '../../tema';
import type { Actividad } from '../dominio/Actividad';
import { actividadRutina } from './fabricas';
import {
  CUMPLIMIENTO_DISPONIBLE,
  PORTADORES,
  estadoVisible,
} from '../dominio/estadoActividad';

/** S3 y la deuda declarada R4-1: dos estados alcanzables, uno declarado. */

describe('estadoVisible · qué estado ve el adulto mayor (S3)', () => {
  const AHORA = Date.parse('2024-03-15T15:00:00.000Z');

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

describe('deuda declarada R4-1: CUMPLIDA no es alcanzable', () => {
  it('CUMPLIMIENTO_DISPONIBLE está false mientras el backend no porte cumplimiento', () => {
    expect(CUMPLIMIENTO_DISPONIBLE).toBe(false);
  });

  it('aun con marcadaCumplida, APPROVED futuro o pasado no cae en CUMPLIDA', () => {
    for (const scheduledAt of [
      '2024-03-15T15:30:00.000Z',
      '2024-03-15T14:00:00.000Z',
    ]) {
      const estado = estadoVisible({
        actividad: actividadRutina({ scheduledAt }),
        ahora: Date.parse('2024-03-15T15:00:00.000Z'),
        marcadaCumplida: true,
      });
      expect(['PARA_HOY', 'VENCIDA']).toContain(estado);
      expect(estado).not.toBe('CUMPLIDA');
    }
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
