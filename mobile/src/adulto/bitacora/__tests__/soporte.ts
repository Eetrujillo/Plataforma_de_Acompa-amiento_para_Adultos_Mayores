import type { DiaDeBitacora, Nota } from '../../../compartido/bitacora/puertoBitacora';
import type { PuertoBitacoraSenior } from '../datos/repositorioBitacora';

/**
 * Fábricas y dobles de la bitácora del adulto mayor (P20 · T3). El sobre de
 * la lectura es el MISMO del contrato compartido: `{ date, notes }` con las
 * notas en el orden del servidor.
 */

export const SENIOR = '507f1f77bcf86cd799439011';
export const CUIDADOR = '507f1f77bcf86cd799439012';

export function notaDe(id: string, createdAt: string, content: string): Nota {
  return {
    id,
    seniorId: SENIOR,
    date: '2026-03-14',
    content,
    createdBy: CUIDADOR,
    createdAt,
  };
}

/** En America/Bogota (UTC-5): 13:00Z son las 08:00 del perfil. */
export const MANANA = notaDe(
  '6710f2a41b2c3d4e5f607182',
  '2026-03-14T13:00:00.000Z',
  'Caminata de la mañana',
);
/** En America/Bogota (UTC-5): 23:00Z son las 18:00 del perfil. */
export const TARDE = notaDe(
  '6710f2a41b2c3d4e5f607183',
  '2026-03-14T23:00:00.000Z',
  'Almuerzo completo',
);

export interface PendienteDeLectura {
  resolver: (sobre: DiaDeBitacora) => void;
  rechazar: (error: unknown) => void;
}

/**
 * Doble del puerto de lectura: sus promesas quedan pendientes hasta que la
 * prueba resuelve o rechaza, en orden de llegada.
 */
export function repositorioConPromesasPendientes(): {
  repositorio: PuertoBitacoraSenior;
  pendientes: PendienteDeLectura[];
} {
  const pendientes: PendienteDeLectura[] = [];
  const repositorio: PuertoBitacoraSenior = {
    leerElDia: () =>
      new Promise<DiaDeBitacora>((resolver, rechazar) => {
        pendientes.push({ resolver, rechazar });
      }),
  };
  return { repositorio, pendientes };
}

/** Doble que contesta SIEMPRE lo mismo: el sobre dado o el rechazo dado. */
export function repositorioQue(responde: DiaDeBitacora | Error): PuertoBitacoraSenior {
  return {
    leerElDia: () =>
      responde instanceof Error ? Promise.reject(responde) : Promise.resolve(responde),
  };
}
