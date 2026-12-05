# HU-002 · Confirmación del correo electrónico

## Resumen

Después de registrarse, el familiar recibe un correo con un enlace de verificación. Confirmar el correo es lo que habilita la cuenta para iniciar sesión.

## Quién la usa

El familiar que acaba de registrarse.

## Qué problema resuelve y por qué se decidió

Alguien podría crear una cuenta con el correo de otra persona. Verificar que esa dirección realmente pertenece a quien dice tenerla evita cuentas falsas y es requisito para poder enviarle en el futuro correos sensibles (como la recuperación de contraseña, HU-004). Además fue "la primera historia de usuario con envío de correo y con límite de tasa" (`odd/tasks/hu-002-confirmacion-correo.md`): abrió el patrón de los correos del sistema y de la protección contra abuso.

## Cómo está hecho

- **Módulo**: `auth`.
- **Rutas**: `POST /api/auth/verify-email` (confirma el token) y `POST /api/auth/resend-verification` (vuelve a enviar el correo), ver `docs/auth-api.md`.
- **Almacenamiento del token**: el token de verificación vive dentro del documento del usuario y nunca viaja en las consultas normales (`select: false` en Mongoose); en la base solo se guarda el resumen criptográfico (SHA-256) del token con un índice para búsquedas rápidas.
- **Envío real**: adaptador de correo con nodemailer (SMTP). Si el servidor no tiene configurado un servidor de correo, el adaptador cambia a un canal de consola para desarrollo.

## Decisiones de diseño y su justificación

| Decisión | Por qué |
| --- | --- |
| Tiempo de vida del token configurable (`EMAIL_VERIFICATION_TTL_HOURS`, 24 h por defecto) | La caducidad limita la ventana en la que un token filtrado sirve; el valor se ajusta sin tocar código. |
| Respuestas idénticas para token vencido, ya usado o malformado | No se le da a un atacante información para distinguir cuál de los tres falló: si todos fallan igual, no hay nada que inferir. |
| Solo se guarda el hash del token | Si llegaran a leak de la base de datos, los tokens no servirían: quien lee el hash no puede reconstruir el enlace. |
| Marcar el correo como verificado es una escritura condicional (atómica) | Dos clics casi simultáneos en el mismo enlace no causan estados inconsistentes. |
| El límite de tasa cuenta también intentos con correos inexistentes | Así no se puede usar el "reenviar" para adivinar qué correos están registrados. Se responde 429 (demasiadas peticiones) igual. |
| Envío del correo con tiempo de espera acotado | Un servidor de correo lento no congela la respuesta del registro. |

## Con qué se conecta

- **HU-001** emite el token al final del registro.
- **HU-003** exige la cuenta verificada antes de permitir iniciar sesión; la cuenta no verificada no entra.
- **HU-004** reutiliza el adaptador de correo y el límite de tasa creados aquí.
