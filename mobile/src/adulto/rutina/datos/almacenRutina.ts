import type { Almacen } from '../../../compartido/almacen/almacen';
import { CLAVES } from '../../../compartido/almacen/almacen';
import type { RespuestaRutina } from '../dominio/Actividad';

/**
 * SN-13: la agenda abre del almacenamiento local y revalida después. Se guarda
 * el último sobre completo, con su `date`, para no mostrar un día con la
 * etiqueta de otro.
 */
export function leerRutinaGuardada(almacen: Almacen): RespuestaRutina | null {
  const crudo = almacen.leer(CLAVES.rutinaDelDia);
  if (crudo === null) {
    return null;
  }
  try {
    const guardada = JSON.parse(crudo) as Partial<RespuestaRutina>;
    if (typeof guardada.date !== 'string' || !Array.isArray(guardada.activities)) {
      return null;
    }
    return { date: guardada.date, activities: guardada.activities };
  } catch {
    return null;
  }
}

export function guardarRutina(almacen: Almacen, rutina: RespuestaRutina): void {
  almacen.escribir(CLAVES.rutinaDelDia, JSON.stringify(rutina));
}

/** Marcas locales de cumplimiento: hoy no hay backend donde escribirlas (R4-1). */
export function leerCumplidasLocales(almacen: Almacen): ReadonlySet<string> {
  const crudo = almacen.leer(CLAVES.cumplidasLocales);
  if (crudo === null) {
    return new Set();
  }
  try {
    const ids = JSON.parse(crudo) as unknown;
    return new Set(Array.isArray(ids) ? ids.filter((id): id is string => typeof id === 'string') : []);
  } catch {
    return new Set();
  }
}
