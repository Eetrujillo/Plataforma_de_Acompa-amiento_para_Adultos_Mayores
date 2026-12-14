import { CLAVES, type Almacen } from '../../../compartido/almacen/almacen';

/**
 * El estado de la guardia se PERSISTE (S4): al abrir la app se reanuda si
 * estaba activa y al cerrar sesión se apaga. La clave vive en `CLAVES`
 * (clave nueva del almacén MMKV del binario familiar) y el valor es
 * exactamente `'true'` o `'false'` — el estado es un interruptor, no un
 * objeto que se corrompe.
 */

export function guardiaPersistida(almacen: Almacen): boolean {
  return almacen.leer(CLAVES.guardiaActiva) === 'true';
}

export function fijarGuardia(almacen: Almacen, activa: boolean): void {
  almacen.escribir(CLAVES.guardiaActiva, activa ? 'true' : 'false');
}
