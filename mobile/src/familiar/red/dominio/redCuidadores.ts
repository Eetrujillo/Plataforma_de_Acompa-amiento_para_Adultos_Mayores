/**
 * Dominio de la red de CUIDADORES del rol Cuidador (T3, specs S3/S4/S6 del
 * `odd/tasks/rol-cuidador.md`). Contratos congelados:
 * `docs/pairing-api.md` § «El QR personal del familiar» y § «El Espacio
 * Cuidador», y `docs/seniors-api.md` § «Asignaciones de cuidadores».
 *
 * OJO con el nombre: esta red es la de cuidadores vinculados a UNA cuenta
 * (T1) y sus asignaciones cuidador×adulto mayor (T2). NO es la red de
 * familiares de un perfil de `perfiles/datos/` — otro concepto con otro
 * puerto (`PuertoRed`), que no se toca acá.
 *
 * Tres piezas puras, sin axios:
 * - los tipos del contrato, tal como las pantallas los necesitan (los `id`
 *   del sobre HTTP ya vienen proyectados con su nombre de relación);
 * - la validación del sobre del QR del familiar EN el cliente, ANTES de
 *   llamar al backend (skill `pairing-link` §2): nunca lanza y el QR del
 *   adulto mayor (`senior-pairing`) se rechaza EXPLÍCITAMENTE (L11);
 * - el mapeo de `error.code` del backend a los resultados tipados que la UI
 *   distingue, por código y jamás por mensaje (RG-2).
 */
import { ErrorDelContrato } from '../../../compartido/http/errores';

/** Un cuidador de la lista de vinculados del FAMILIAR (GET caregivers). */
export interface CuidadorVinculado {
  caregiverId: string;
  fullName: string;
  linkedAt: string;
}

/** Un familiar de la lista del CUIDADOR (GET familiars, red T1 vista del cuidador). */
export interface FamiliarVinculado {
  familiarId: string;
  fullName: string;
  linkedAt: string;
}

/**
 * Una asignación cuidador×adulto mayor, vista del FAMILIAR que administra
 * el perfil (S4/S6): el sub-recurso de `docs/seniors-api.md`.
 */
export interface AsignacionCuidador {
  seniorId: string;
  caregiverId: string;
  fullName: string;
  trusted: boolean;
  assignedAt: string;
}

/**
 * Un perfil del Espacio Cuidador (GET /api/network/assignments): lo que otro
 * familiar asignó a ESTE cuidador de la sesión. Sin `caregiverId` — es el
 * propio (S4): la autoridad fina la resuelve el servidor por RELACIÓN.
 */
export interface AsignacionEnEspacioCuidador {
  seniorId: string;
  fullName: string;
  trusted: boolean;
  assignedAt: string;
}

/**
 * La credencial del QR personal del familiar (201 de POST /api/network/qr):
 * el token NO viaja en la respuesta — la única copia en claro está dentro de
 * `qrCodeDataUrl` (skill `qr-adapter` §1). Emitir y regenerar es el MISMO
 * POST y el servidor invalida los QR previos.
 */
export interface CredencialQrRed {
  familiarId: string;
  expiresAt: string;
  qrCodeDataUrl: string;
}

// ---------------------------------------------------------------------------
// El sobre del QR del familiar, validado antes de tocar la red.
// ---------------------------------------------------------------------------

/** El sobre exacto del contrato (`backend/src/modules/network/domain/networkToken.ts`). */
export interface SobreQrRed {
  type: 'caregiver-network';
  token: string;
}

const PATRON_TOKEN = /^[A-Za-z0-9_-]{43}$/;

/**
 * La validación devuelve el token (clase `VALIDO`) o un resultado tipado:
 * el QR del ADULTO MAYOR se rechaza con su propia clase (`QR_SENIOR_PAIRING`)
 * y todo lo demás — un QR de otro producto, una URL, un token fuera de la
 * forma de 43 base64url, un JSON que no parsea o campos de más — es
 * `QR_AJENO`. Nunca lanza: el fallo de parseo es la misma salida.
 */
export type ResultadoSobreQrRed =
  | { clase: 'VALIDO'; token: string }
  | { clase: 'QR_SENIOR_PAIRING' }
  | { clase: 'QR_AJENO' };

function esSobreDeRed(valor: unknown): valor is SobreQrRed {
  if (typeof valor !== 'object' || valor === null) {
    return false;
  }
  const sobre = valor as Record<string, unknown>;
  // Exactamente dos campos: el discriminante y el token (sobreQr del adulto
  // mayor aplica el mismo «nada más»).
  if (Object.keys(sobre).length !== 2) {
    return false;
  }
  return (
    sobre.type === 'caregiver-network' &&
    typeof sobre.token === 'string' &&
    PATRON_TOKEN.test(sobre.token)
  );
}

export function validarSobreQrRed(texto: string): ResultadoSobreQrRed {
  let valor: unknown;
  try {
    valor = JSON.parse(texto) as unknown;
  } catch {
    return { clase: 'QR_AJENO' };
  }
  if (
    typeof valor === 'object' &&
    valor !== null &&
    (valor as Record<string, unknown>).type === 'senior-pairing'
  ) {
    // El QR del adulto mayor no es para esta red (L11): salida propia, aun
    // cuando el token viniera malformado.
    return { clase: 'QR_SENIOR_PAIRING' };
  }
  return esSobreDeRed(valor) ? { clase: 'VALIDO', token: valor.token } : { clase: 'QR_AJENO' };
}

// ---------------------------------------------------------------------------
// El mapeo de `error.code` del backend a resultados tipados (RG-2).
// ---------------------------------------------------------------------------

/**
 * Lo que una operación del puerto devuelve: éxito con los datos del contrato,
 * o un fallo tipado. Nunca lanza por un error del servidor.
 */
export type ResultadoRed<T> = { clase: 'EXITO'; datos: T } | FalloRed;

/**
 * Los códigos que la UI distingue (docs/pairing-api.md § red de cuidadores y
 * docs/seniors-api.md § asignaciones), una salida por código:
 * - `NOT_FOUND` es el 404 uniforme (desvincular, cuidador fuera de la red,
 *   asignación inexistente, token desconocido): nunca confirma que un id
 *   exista;
 * - `VALIDATION_ERROR` es el 400 genérico del canje (token malformado,
 *   vencido o reemplazado — el cliente no distingue cuál de los tres);
 * - `NETWORK_QR_UNAVAILABLE` es el 503 del codificador: se puede reintentar.
 * Los demás códigos del contrato (`CONFLICT` del token ya usado, `INVALID_BODY`,
 * `SENIOR_NOT_FOUND`, 500…) suben en `OTRO_ERROR` con SU código y SU mensaje,
 * sin inventar ninguno nuevo.
 */
export type FalloRed =
  | { clase: 'TERMS_NOT_ACCEPTED' }
  | { clase: 'NETWORK_SELF_LINK' }
  | { clase: 'NETWORK_ALREADY_LINKED' }
  | { clase: 'NETWORK_QR_UNAVAILABLE' }
  | { clase: 'NOT_FOUND' }
  | { clase: 'ASSIGNMENT_ALREADY_ACTIVE' }
  | { clase: 'VALIDATION_ERROR' }
  | { clase: 'OTRO_ERROR'; codigo: string; mensaje: string }
  | { clase: 'SIN_CONEXION' };

/**
 * Traduce un error capturado a `FalloRed`, por `error.code` del sobre del
 * contrato y jamás por mensaje. Todo lo que no es un código con salida propia
 * (los errores sin respuesta y los de fuera del contrato incluidos) cae en
 * `SIN_CONEXION` — el mismo criterio de `adulto/vinculo/datos/situaciones.ts`.
 */
export function falloDeRed(error: unknown): FalloRed {
  if (error instanceof ErrorDelContrato) {
    switch (error.codigo) {
      // Cada salida propia es la del código exacto del contrato.
      case 'TERMS_NOT_ACCEPTED':
      case 'NETWORK_SELF_LINK':
      case 'NETWORK_ALREADY_LINKED':
      case 'NETWORK_QR_UNAVAILABLE':
      case 'NOT_FOUND':
      case 'ASSIGNMENT_ALREADY_ACTIVE':
      case 'VALIDATION_ERROR':
        return { clase: error.codigo };
      default:
        return { clase: 'OTRO_ERROR', codigo: error.codigo, mensaje: error.message };
    }
  }
  return { clase: 'SIN_CONEXION' };
}
