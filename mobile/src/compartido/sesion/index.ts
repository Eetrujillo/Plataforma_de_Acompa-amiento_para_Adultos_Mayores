/**
 * Barrel del módulo de sesión: el puerto, la sesión y el adaptador real.
 * Fábrica del adaptador aparte, porque los tests importan el puerto y la
 * sesión pura, nunca el módulo nativo.
 */
export * from './puertoSecretos';
export * from './sesion';
export { crearBovedaKeychain, crearBovedaFamiliar, SERVICIO_SESION_SENIOR, SERVICIO_SESION_FAMILIAR } from './adaptadorKeychain';
