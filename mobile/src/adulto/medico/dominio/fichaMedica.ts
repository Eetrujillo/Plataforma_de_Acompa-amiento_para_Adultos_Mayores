/**
 * P15 · la ficha del contrato (docs/seniors-api.md § GET /:id/medical). La
 * proyección son EXACTAMENTE cinco campos: el cliente no omite alergias
 * «por prudencia» ni inventa lo que el contrato no manda (S1, S2).
 * `emergencyContact` puede no venir: una ficha sin contacto es un estado real
 * del P13 (S7), no una respuesta rota.
 */
export interface ContactoEmergencia {
  fullName: string;
  /** El número EXACTO del contrato, 6 a 20 caracteres de `+`, dígitos, espacios y guiones (S8). */
  phone: string;
}

export interface FichaMedica {
  bloodType: string;
  allergies: string[];
  conditions: string[];
  medications: string[];
  emergencyContact: ContactoEmergencia | null;
}

/** Una respuesta que no tiene la forma del contrato no se interpreta (S5, RG-2). */
export class FichaFueraDeContrato extends Error {
  constructor() {
    super('la ficha médica no tiene la forma del contrato');
    this.name = 'FichaFueraDeContrato';
  }
}

function sonTextos(valor: unknown): valor is string[] {
  return Array.isArray(valor) && valor.every(item => typeof item === 'string');
}

function contactoDe(valor: unknown): ContactoEmergencia | null {
  if (valor === null || valor === undefined) {
    return null;
  }
  if (typeof valor !== 'object') {
    throw new FichaFueraDeContrato();
  }
  const contacto = valor as Record<string, unknown>;
  if (typeof contacto.fullName !== 'string' || typeof contacto.phone !== 'string') {
    throw new FichaFueraDeContrato();
  }
  // F5: un contacto EN BLANCO no llega a pantalla — dibujaría un intent
  // muerto «Llamar a » con `tel:` vacío. Rechazar es la única verdad: el
  // sobre mismo quedó mal, y el error visible es mejor que un botón muerto.
  if (contacto.fullName.trim() === '' || contacto.phone.trim() === '') {
    throw new FichaFueraDeContrato();
  }
  // S8: ni el nombre ni el número se corrigen — llegan tal cual el servidor.
  return { fullName: contacto.fullName, phone: contacto.phone };
}

/**
 * El mapeo es el pasamanos: devuelve los cinco campos del contrato y de la
 * respuesta sólo se sostienen cadenas y arreglos de cadenas. Una respuesta
 * que no llega completa se rechaza en vez de pintarse a medias (S5).
 */
export function fichaDelCuerpo(valor: unknown): FichaMedica {
  if (typeof valor !== 'object' || valor === null) {
    throw new FichaFueraDeContrato();
  }
  const ficha = valor as Record<string, unknown>;
  if (
    typeof ficha.bloodType !== 'string' ||
    !sonTextos(ficha.allergies) ||
    !sonTextos(ficha.conditions) ||
    !sonTextos(ficha.medications)
  ) {
    throw new FichaFueraDeContrato();
  }
  return {
    bloodType: ficha.bloodType,
    allergies: ficha.allergies,
    conditions: ficha.conditions,
    medications: ficha.medications,
    emergencyContact: contactoDe(ficha.emergencyContact),
  };
}
