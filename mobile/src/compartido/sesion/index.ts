/**
 * Barrel del módulo de sesión: el puerto, la sesión y el adaptador real.
 * Fábrica del adaptador aparte, porque los tests importan el puerto y la
 * sesión pura, nunca el módulo nativo.
 */
export * from './puertoSecretos';
export * from './sesion';
export { crearBovedaKeychain, SERVICIO_SESION_SENIOR } from './adaptadorKeychain';
