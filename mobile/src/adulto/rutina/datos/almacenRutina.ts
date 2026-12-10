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

/**
 * S7: las marcas locales de cumplimiento ALMACENADAS se retiró: la verdad es
 * el `completedAt` del servidor y la marca optimista del toque vive en memoria
 * (`useRutina`), nunca en el almacén. Un cache local que dijera «cumplida»
 * cuando el servidor no la confirmó sería una mentira.
 */
