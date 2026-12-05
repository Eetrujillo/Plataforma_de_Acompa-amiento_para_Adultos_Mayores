# HU-004 · Recuperación de contraseña

## Resumen

Si el familiar olvidó su contraseña, pide un enlace de restablecimiento por correo. El enlace es de un solo uso y vence en 60 minutos; al usarlo elige una contraseña nueva.

## Quién la usa

El familiar que ya tiene cuenta pero no recuerda su contraseña.

## Qué problema resuelve y por qué se decidió

Autonomía del usuario: recuperar el acceso sin depender de soporte humano. Se decidió usar una **colección propia para estos tokens en lugar de reutilizar el mecanismo de verificación de correo**: "un enlace de verificación de correo no puede cambiar la contraseña" (`odd/tasks/hu-004-recuperacion-password.md`). Mantener ambos flujos separados evita que un token de menor poder (verificar el correo) sirva para uno mayor (tomar la cuenta).

## Cómo está hecho

- **Módulo**: `auth`.
- **Rutas**: `POST /api/auth/forgot-password` y `POST /api/auth/reset-password`, ver `docs/auth-api.md`.
- **Colección dedicada** `PasswordResetToken` con el hash del token e índice único por correo (solo hay una solicitud activa por correo).
- **Consumo atómico**: el restablecimiento es una escritura condicional del tipo `updateOne({ tokenHash, usedAt: null, expiresAt: { $gt: ahora } })`.

## Decisiones de diseño y su justificación

| Decisión | Por qué |
| --- | --- |
| Respuesta genérica y siempre 202 | El sistema no revela si el correo existe o no; un atacante no puede usar esta ruta para enumerar cuentas. La dirección solo se escribió si era correcta. |
| Tiempo de vida de 60 minutos | El enlace debe ser cómodo (recuperarse ahora) pero corto (ventana de abuso mínima). |
| Enlace de un solo uso y sin distinguir "vencido" de "usado" | Respuestas uniformes; el token no puede reutilizarse ni ser adivinado. |
| Si la escritura de la contraseña falla, "la cuenta queda intacta" | El token consume al final; un fallo posterior deja el sistema en el estado previo, no en uno a medias. |
| Sube la versión de sesión | Al cambiar la contraseña, todas las sesiones anteriores quedan inválidas: si alguien tenía acceso con la contraseña vieja, lo pierde. |

## Con qué se conecta

- Reutiliza el adaptador de correo y el límite de tasa de **HU-002**.
- Sube la `sessionVersion` que **HU-003** define en el token, cerrando sesiones activas.
