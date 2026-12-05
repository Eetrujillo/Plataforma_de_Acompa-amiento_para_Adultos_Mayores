# HU-003 · Inicio de sesión con bloqueo por intentos

## Resumen

El familiar entra a la plataforma con su correo y contraseña y recibe una sesión firmada (token JWT). Tras cinco intentos fallidos en 15 minutos la cuenta queda bloqueada temporalmente.

## Quién la usa

El familiar registrado y verificado.

## Qué problema resuelve y por qué se decidió

Es la defensa para ataques de fuerza bruta: alguien que pruebe contraseñas una y otra vez contra una cuenta. La historia fue "la primera que firmó tokens y la primera que expuso una ruta privada" (`odd/tasks/hu-003-login-bloqueo.md`), así que fijó el patrón de sesión y de protección de rutas de todo el sistema.

## Cómo está hecho

- **Módulo**: `auth`.
- **Rutas**: `POST /api/auth/login` y `GET /api/auth/me` (identidad propia), ver `docs/auth-api.md`.
- **Caso de uso** con puertos separados: consulta de credenciales, firma del token y contadores de protección.
- **Bloqueo atómico**: el contador de intentos se incrementa con una operación `$inc` de MongoDB dentro del documento del usuario; las reglas (cuándo bloquear, cuándo expira) son lógica pura en `domain/loginLockout.ts`.

## Decisiones de diseño y su justificación

| Decisión | Por qué |
| --- | --- |
| 5 intentos fallidos en 15 minutos, guardados en la base | El bloqueo sobrevive a un reinicio del servidor y se aplica en todos los servidores si hubiera varios. |
| Error idéntico (byte a byte) para correo inexistente y contraseña incorrecta | Si se distinguieran, un atacante podría saber qué correos están registrados (fuga de información). Con respuestas iguales no hay manera de adivinar. |
| Claims mínimos en el token: `sub`, `role`, `email`, `sv` | El token viaja en cada petición y es legible por quien lo tenga; se limita a lo necesario para autorizar. |
| `sv` (versión de sesión) | Comparar la versión del token contra la del usuario permite invalidar **todas** las sesiones de una cuenta de golpe (por ejemplo, al cambiar la contraseña) sinningar tabla de tokens revocados. |
| Contraataque por IP además del bloqueo por cuenta | Evita que alguien bloquee la cuenta de otra persona a propósito (el bloqueo por cuenta, si fuera el único, sería un arma). |

## Con qué se conecta

- Dá la sesión que toda ruta privada exige.
- **HU-004** sube la versión de sesión al restablecer la contraseña, cerrando todas las sesiones anteriores.
