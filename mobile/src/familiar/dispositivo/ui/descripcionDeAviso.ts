import type { PerfilSenior } from '../../perfiles/datos/puertoPerfiles';

/**
 * Los textos derivados del aviso de desconexión (P24 · T1): RG-5 — la hora
 * que se MUESTRA se resuelve con `Intl` en la zona del PERFIL, la que el
 * servidor usó para resolver su día; acá no se calcula ningún instante. El
 * mismo criterio de `sos/ui/descripcionDeAlerta.ts`, para el aviso de
 * HU-028.
 */

/** `14/03/2026 08:00` en la zona del perfil: fecha y hora de pared juntas. */
export function instanteDeLaDesconexion(lastSeenAt: string, timezone: string): string {
  const partes = new Intl.DateTimeFormat('es', {
    timeZone: timezone,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date(lastSeenAt));
  const valorDe = (tipo: string): string => partes.find(parte => parte.type === tipo)?.value ?? '';
  return `${valorDe('day')}/${valorDe('month')}/${valorDe('year')} ${valorDe('hour')}:${valorDe(
    'minute',
  )}`;
}

/**
 * El nombre y la zona del aviso salen de la LISTA que el panel ya tiene —
 * nunca del evento, que sólo trae el `seniorId` (S1). Un perfil que la
 * lista no conoce no inventa nombre: se dice tal cual, y su zona cae a la
 * por defecto del contrato (RG-5), jamás a la del teléfono.
 */
export interface PerfilDelAviso {
  conocido: boolean;
  nombre: string;
  zona: string;
}

export function perfilDelAviso(seniorId: string, perfiles: PerfilSenior[]): PerfilDelAviso {
  const encontrado = perfiles.find(perfil => perfil.id === seniorId);
  if (encontrado === undefined) {
    return { conocido: false, nombre: 'un adulto mayor', zona: 'America/Bogota' };
  }
  return { conocido: true, nombre: encontrado.fullName, zona: encontrado.timezone };
}
