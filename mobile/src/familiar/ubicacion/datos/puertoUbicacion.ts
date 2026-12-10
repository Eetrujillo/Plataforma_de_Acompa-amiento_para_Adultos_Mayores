/**
 * Puerto de la lectura de la ubicación en el binario FAMILIAR (P23 ·
 * HU-027, `docs/location-api.md`). Las pantallas hablan con este puerto; el
 * adaptador vive en `ubicacionApi.ts` y los dobles de los tests no tocan
 * axios. La ESCRITURA del punto es del adulto mayor (`SENIOR_SELF`): el
 * familiar sólo LEE.
 */

/**
 * El punto en JSON son los SIETE campos del contrato y ninguno más:
 * `lat`/`lng` son la medición del GPS del teléfono del adulto mayor,
 * `capturedAt` es el instante que EL CLIENTE capturó (la hora que la
 * pantalla muestra) y `recordedAt` es la llegada sellada por el reloj del
 * SERVIDOR. `accuracy` sale del JSON sólo cuando el punto la trae.
 */
export interface PuntoDeUbicacion {
  id: string;
  seniorId: string;
  lat: number;
  lng: number;
  accuracy?: number;
  /** El instante de la CAPTURA: el que la hora mostrada resuelve (RG-5). */
  capturedAt: string;
  recordedAt: string;
}

/**
 * El sobre de la lectura del día: `{ date, points }` con los puntos
 * ASCENDENTES por `capturedAt` — orden que decidió el SERVIDOR y que el
 * cliente no reordena ni recalcula (RG-2). El `date` es el día local
 * `YYYY-MM-DD` que el servidor resolvió (el pedido, o el hoy del perfil).
 */
export interface DiaDeUbicacion {
  date: string;
  points: PuntoDeUbicacion[];
}

export interface PuertoUbicacion {
  /**
   * GET …/location: los puntos del día pedido o del hoy del perfil; un día
   * sin puntos es `200` con `points: []`, no un error (S2).
   */
  leerPuntos(seniorId: string, dia?: string): Promise<DiaDeUbicacion>;
}
