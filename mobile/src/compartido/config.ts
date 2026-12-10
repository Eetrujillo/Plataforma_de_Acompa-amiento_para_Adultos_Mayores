/**
 * Configuración de compilación de los dos binarios.
 *
 * `APP_URL` es la única URL del cliente y apunta al backend del contrato
 * (`docs/activities-api.md`, prefijo `/api`). Se deja como constante porque el
 * proyecto no tiene todavía inyección de entorno en el build; cuando exista, el
 * valor entra por acá y ningún otro archivo cambia.
 *
 * `10.0.2.2` es el host visto desde el emulador de Android, y el backend escucha
 * en `3500` (AGENTS.md, stack). En un teléfono real hay que apuntar a la IP de
 * la máquina: es un valor de build, no de código.
 */
export const APP_URL = 'https://adulto-mayor.apolobyte.online';
