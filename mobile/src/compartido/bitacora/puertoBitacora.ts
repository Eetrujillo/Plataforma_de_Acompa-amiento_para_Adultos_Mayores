/**
 * Puerto de la bitácora (HU-021 escritura, HU-022 lectura), compartido por
 * los DOS binarios: el contrato `docs/logbook-api.md` sirve la misma ruta al
 * adulto mayor y al familiar y lo único que cambia es la sesión que pide.
 * Las pantallas hablan con este puerto; el adaptador HTTP vive en
 * `bitacoraApi.ts` y los dobles de los tests no tocan axios.
 */

/**
 * La nota en JSON son los SEIS campos del contrato y ninguno más: el
 * `timezone` con el que el servidor resolvió el día no sale en el sobre.
 */
export interface Nota {
  id: string;
  seniorId: string;
  /** El día local `YYYY-MM-DD` que el servidor resolvió (o el que se le pidió). */
  date: string;
  /** El contenido YA normalizado por el servidor, tal cual quedó guardado. */
  content: string;
  /** La sesión que la escribió: historia, no propiedad de la nota. */
  createdBy: string;
  /** El instante del reloj del SERVIDOR, leído una sola vez por pedido. */
  createdAt: string;
}

/** El sobre de la lectura del día: `{ date, notes }` con las notas en orden de `createdAt`. */
export interface DiaDeBitacora {
  date: string;
  notes: Nota[];
}

/**
 * El cuerpo del alta: SÓLO `content` y `date`. `createdAt`, `createdBy`,
 * `seniorId` e `id` los pone el servidor y mandarlos es `400 INVALID_BODY`.
 */
export interface CuerpoDeNota {
  content: string;
  /** Sin día, el servidor usa el HOY DEL PERFIL (su zona, no la del teléfono). */
  date?: string;
}

/** El sobre del alta: la nota que acabó de crearse. */
export interface SobreDeNota {
  note: Nota;
}

/**
 * El alcance del avance (S8): la enumeración CERRADA del contrato. Cualquier
 * otro valor — `year`, vacío, mayúsculas — es `400 INVALID_PERIOD` del lado
 * del servidor, y el cliente no lo manda porque el tipo no se lo permite.
 */
export type PeriodoDeAvance = 'day' | 'week' | 'month';

/** Las cuatro cifras del rango, derivadas por el SERVIDOR al leer. */
export interface ResumenDeAvance {
  total: number;
  completed: number;
  expired: number;
  /**
   * Se muestra TAL CUAL: el invariante `completed + expired + pending ===
   * total` es del servidor, y el cliente no lo re-deriva — si un día el
   * sobre viniera distinto, la tarjeta mentiría al restarlo por su cuenta.
   */
  pending: number;
}

/**
 * El sobre del avance: el rango es el `from`/`to` que vuelve — el servidor
 * calcula el rango (`week` = la semana ISO, `month` = el mes calendario) y
 * el cliente no pide ni arma otro.
 */
export interface SobreDeAvance {
  period: PeriodoDeAvance;
  from: string;
  to: string;
  summary: ResumenDeAvance;
}

export interface PuertoBitacora {
  /** GET …/logbook: el día pedido o el hoy del perfil; sin notas es `[]`, no error. */
  listarNotas(seniorId: string, dia?: string): Promise<DiaDeBitacora>;
  /** POST …/logbook: la nota SE AGREGA — dos pedidos iguales son dos notas. */
  crearNota(seniorId: string, cuerpo: CuerpoDeNota): Promise<SobreDeNota>;
  /**
   * GET …/progress (S8): las cuatro cifras del alcance pedido, en UNA ruta
   * para los tres. Sin día es el hoy del perfil, que el servidor resuelve;
   * un rango vacío es `200` con las cifras en cero, no un error.
   */
  leerAvance(
    seniorId: string,
    period: PeriodoDeAvance,
    dia?: string,
  ): Promise<SobreDeAvance>;
}
