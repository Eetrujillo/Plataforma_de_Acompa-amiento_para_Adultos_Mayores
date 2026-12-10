/**
 * S6: cada 400 del alta se muestra junto al campo que señala, con el
 * mensaje del sobre y nada más (RG-2). Los códigos de negocio apuntan
 * DIRECTO a su campo; el 400 INVALID_BODY marca el campo en `details.field`
 * del sobre. Un código que el contrato no enumera no apunta a ningún campo.
 */
export type CampoDeAlta =
  | 'nombre'
  | 'zona'
  | 'sanguineo'
  | 'alergias'
  | 'condiciones'
  | 'medicacion'
  | 'contacto';

export function campoDeAlta(error: { codigo: string; campo: string | undefined }): CampoDeAlta | null {
  switch (error.codigo) {
    case 'INVALID_NAME':
      return 'nombre';
    case 'INVALID_TIMEZONE':
      return 'zona';
    case 'INVALID_BLOOD_TYPE':
      return 'sanguineo';
    case 'INVALID_ALLERGIES':
      return 'alergias';
    case 'INVALID_CONDITIONS':
      return 'condiciones';
    case 'INVALID_MEDICATIONS':
      return 'medicacion';
    case 'INVALID_EMERGENCY_CONTACT':
      return 'contacto';
    case 'INVALID_BODY':
      switch (error.campo) {
        case 'fullName':
          return 'nombre';
        case 'timezone':
          return 'zona';
        case 'bloodType':
          return 'sanguineo';
        case 'allergies':
          return 'alergias';
        case 'conditions':
          return 'condiciones';
        case 'medications':
          return 'medicacion';
        case 'emergencyContact':
          return 'contacto';
        default:
          return null;
      }
    default:
      return null;
  }
}
