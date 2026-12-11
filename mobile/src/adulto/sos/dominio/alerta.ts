/**
 * S9: la alerta del sobre `{ alert }`. `null` significa «este adulto no tiene
 * una emergencia activa» — estado normal, no error (docs/sos-api.md). El
 * mapeo es el MISMO para el POST y el GET: los cinco campos del contrato, sin
 * `location` (HU-027) ni estados derivados (S6). Esta HU sólo ve `ACTIVE`.
 */
export type EstadoAlertaSos = 'ACTIVE';

export interface AlertaSos {
  /** El id del servidor: dato, nunca se muestra al adulto (SN-6). */
  id: string;
  seniorId: string;
  status: EstadoAlertaSos;
  /** Instante del toque: el cliente lo manda y el sobre lo devuelve (S4). */
  activatedAt: string;
  reportedAt: string;
}

/** Una respuesta que no tiene la forma del contrato no se interpreta (S12). */
export class SobreFueraDeContrato extends Error {
  constructor() {
    super('la respuesta del SOS no tiene la forma del contrato');
    this.name = 'SobreFueraDeContrato';
  }
}

function esAlerta(valor: unknown): valor is AlertaSos {
  if (typeof valor !== 'object' || valor === null) {
    return false;
  }
  const alerta = valor as Record<string, unknown>;
  return (
    typeof alerta.id === 'string' &&
    typeof alerta.seniorId === 'string' &&
    alerta.status === 'ACTIVE' &&
    typeof alerta.activatedAt === 'string' &&
    typeof alerta.reportedAt === 'string'
  );
}

/**
 * S7: `201` y `200` llegan con el MISMO sobre `{ alert }` (o `{ alert: null }`
 * en la lectura): un solo parser para las dos llamadas.
 */
export function alertaDelSobre(sobre: unknown): AlertaSos | null {
  if (typeof sobre !== 'object' || sobre === null) {
    throw new SobreFueraDeContrato();
  }
  const alerta = (sobre as { alert?: unknown }).alert;
  if (alerta === null) {
    return null;
  }
  if (!esAlerta(alerta)) {
    throw new SobreFueraDeContrato();
  }
  return alerta;
}
