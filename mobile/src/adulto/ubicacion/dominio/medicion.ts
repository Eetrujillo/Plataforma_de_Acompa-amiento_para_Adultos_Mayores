import type { PuntoUbicacion } from './punto';

/**
 * P23 · T2 (S5): el puerto del GPS del teléfono, estrecho a propósito. La
 * composición ata el adaptador del dispositivo; las pantallas y el envío
 * hablan puertos, y las pruebas pasan sus dobles.
 */
export type EstadoPermisoUbicacion = 'concedido' | 'noConcedido';

/**
 * Una medición del teléfono ES el punto del contrato (S4): la misma forma
 * que viaja en el cuerpo de `POST …/location` y en el `location` del SOS.
 */
export type MedicionUbicacion = PuntoUbicacion;

export interface MedidorUbicacion {
  /**
   * Consulta de SÓLO lectura, sin pedir nada: el estado se muestra
   * verificado, no supuesto (S5).
   */
  consultarPermiso(): Promise<EstadoPermisoUbicacion>;

  /**
   * Pide el permiso con el diálogo del sistema, llamado por una ACCIÓN
   * visible de la pantalla — un permiso pedido sin ser visto es un permiso
   * perdido (misma regla de las alarmas exactas).
   */
  pedirPermiso(): Promise<EstadoPermisoUbicacion>;

  /**
   * S5: `null` es «sin medición» — sin permiso o sin señal. NUNCA se
   * inventan coordenadas ni se reusa «la última conocida»: sin medición no
   * hay punto que enviar.
   */
  medir(): Promise<MedicionUbicacion | null>;
}

/**
 * Guarda para la carrera del SOS (T3): sólo una medición COMPLETA entra al
 * cuerpo de la alerta. Un objeto a medias no viaja jamás como coordenada.
 */
export function esMedicion(valor: unknown): valor is MedicionUbicacion {
  if (typeof valor !== 'object' || valor === null) {
    return false;
  }
  const medicion = valor as Record<string, unknown>;
  if (typeof medicion.lat !== 'number' || !Number.isFinite(medicion.lat)) {
    return false;
  }
  if (medicion.lat < -90 || medicion.lat > 90) {
    return false;
  }
  if (typeof medicion.lng !== 'number' || !Number.isFinite(medicion.lng)) {
    return false;
  }
  if (medicion.lng < -180 || medicion.lng > 180) {
    return false;
  }
  if (typeof medicion.capturedAt !== 'string') {
    return false;
  }
  if (
    medicion.accuracy !== undefined &&
    (typeof medicion.accuracy !== 'number' || !Number.isFinite(medicion.accuracy))
  ) {
    return false;
  }
  return true;
}
