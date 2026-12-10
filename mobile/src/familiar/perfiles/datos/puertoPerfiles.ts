/**
 * Puerto de perfiles del adulto mayor (tramo B, T1). Los contratos congelados
 * son `docs/seniors-api.md`: `GET /api/seniors`, `GET /api/seniors/:id` y
 * `POST /api/seniors`. Las pantallas hablan con este puerto; el adaptador de
 * HTTP vive en `perfilesApi.ts` y los dobles de los tests no tocan axios.
 */

/**
 * S4: la proyección pública del contrato es TODO lo que el panel puede
 * mostrar. No hay conteo de actividades, ni progreso del día, ni SOS acá ni
 * en ninguna pantalla que la consuma.
 */
export interface PerfilSenior {
  id: string;
  fullName: string;
  timezone: string;
  linkStatus: EstadoVinculo;
  createdAt: string;
}

/** El contrato tiene dos estados y ninguno más: el canje del QR los escribe, nunca el panel. */
export type EstadoVinculo = 'PENDING' | 'LINKED';

/** S6: enumeración cerrada del grupo sanguíneo. Fuera de estos ocho no hay envío. */
export const GRUPOS_SANGUINEOS = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'] as const;
export type GrupoSanguineo = (typeof GRUPOS_SANGUINEOS)[number];

/** S6: tope del contrato para las listas: 20 ítems de 80 caracteres. */
export const MAX_ITEMS_DE_LISTA = 20;
export const MAX_LARGO_DE_ITEM = 80;

/**
 * El cuerpo del alta es el del contrato, plano: `fullName`, `timezone`
 * (opcional; el servidor cae a `America/Bogota` cuando falta), la ficha
 * médica y el contacto. S7: no lleva —ni va a llevar— PIN, clave ni
 * credencial del adulto mayor. S5: el `caregiverId` lo pone el servidor
 * desde la sesión; el cliente no lo manda bajo ninguna forma.
 */
export interface DatosAltaPerfil {
  fullName: string;
  /** S8: la zona se ELIGE de una lista cerrada de IANA; Bogotá por defecto. */
  timezone: string;
  bloodType?: GrupoSanguineo;
  allergies: string[];
  conditions: string[];
  medications: string[];
  emergencyContact: { fullName: string; phone: string };
}

export interface PuertoPerfiles {
  /** S1: GET /api/seniors — el orden lo impone el servidor: ni reordenar ni filtrar. */
  listar(): Promise<PerfilSenior[]>;
  /** S2: GET /api/seniors/:id — ajeno, inexistente, mal formado o CAREGIVER es el mismo 404. */
  obtener(id: string): Promise<PerfilSenior>;
  /** S5: POST /api/seniors — el alta responde la proyección pública con `linkStatus` PENDING. */
  crear(datos: DatosAltaPerfil): Promise<PerfilSenior>;
}
