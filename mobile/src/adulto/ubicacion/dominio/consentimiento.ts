/**
 * P23 · T1 (S1): el consentimiento de ubicación vive EN EL PROPIO PERFIL y
 * el cliente no lo inventa. El sobre de las dos rutas de consentimiento es
 * `{ locationConsent: { grantedAt, revokedAt } }` — los dos instantes los
 * fija el SERVIDOR con su reloj (ley-1581 §8): el cliente los muestra, nunca
 * los manda ni elige cuándo.
 */
export interface ConsentimientoUbicacion {
  /** Instante del otorgamiento, o `null` mientras nunca se haya dado. */
  grantedAt: string | null;
  /** Instante de la revocación, o `null` mientras el permiso siga vigente. */
  revokedAt: string | null;
}

/** Una respuesta que no tiene la forma del contrato no se interpreta (RG-2). */
export class SobreFueraDeContrato extends Error {
  constructor() {
    super('la respuesta del consentimiento no tiene la forma del contrato');
    this.name = 'SobreFueraDeContrato';
  }
}

function esInstanteONull(valor: unknown): valor is string | null {
  return valor === null || typeof valor === 'string';
}

/**
 * El sobre `{ locationConsent }` es el mismo para el otorgamiento y la
 * revocación (S1: `200` siempre): un solo parser para las dos rutas.
 */
export function consentimientoDelSobre(sobre: unknown): ConsentimientoUbicacion {
  if (typeof sobre !== 'object' || sobre === null) {
    throw new SobreFueraDeContrato();
  }
  const crudo = (sobre as { locationConsent?: unknown }).locationConsent;
  if (typeof crudo !== 'object' || crudo === null) {
    throw new SobreFueraDeContrato();
  }
  const { grantedAt, revokedAt } = crudo as Record<string, unknown>;
  if (!esInstanteONull(grantedAt) || !esInstanteONull(revokedAt)) {
    throw new SobreFueraDeContrato();
  }
  return { grantedAt, revokedAt };
}

/**
 * S1: vigente es OTORGADO y NO revocado. Nunca-otorgado y revocado son lo
 * mismo para el envío — el servidor responde el mismo `403
 * LOCATION_CONSENT_REQUIRED` por los dos.
 */
export function tieneConsentimientoVigente(consentimiento: ConsentimientoUbicacion): boolean {
  return consentimiento.grantedAt !== null && consentimiento.revokedAt === null;
}
