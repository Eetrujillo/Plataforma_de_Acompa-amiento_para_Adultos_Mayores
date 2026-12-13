# HU-011 · Red de cuidadores por invitación

## Resumen

Un familiar ya vinculado puede invitar a otro familiar al mismo adulto mayor. La invitación viaja por correo con un token propio, nunca mediante el QR del dispositivo.

## Quién la usa

El familiar vinculado (invita) y el familiar invitado (acepta desde su propia cuenta).

## Qué problema resuelve y por qué se decidió

Familias reales: la hija que administra manda la invitación al hermano que vive lejos. Se decidió que la invitación tenga **su propio token** y no reuse el QR del adulto mayor, porque ese QR significa "este es su dispositivo" (`docs/backlog.md`) y usarlo como invitación confundiría dos actos distintos: conectar el teléfono de la persona mayor y sumar un cuidador.

## Cómo está hecho

- **Módulo**: `seniors`.
- **Cinco rutas** (ver `docs/seniors-api.md`): crear invitación, listar, revocar, aceptar y designar cuidador principal.
- **Colección** `caregiverinvitations` con hash SHA-256 del token y tiempo de vida de 72 horas.
- **Índice parcial único** sobre pares `(seniorId, correo)` pero **solo entre las pendientes**: puede existir una invitación anterior ya usada y a la vez una nueva pendiente para el mismo correo.

## Decisiones de diseño y su justificación

| Decisión | Por qué |
| --- | --- |
| Responder 202 siempre, exista o no la cuenta del invitado | Igual que en la recuperación de contraseña: no se revela a un atacante qué correos están asociados a la familia. |
| Aceptación atómica con la sesión del **invitado** | Quien acepta es quien demuestra que le pertenece la invitación; si dos clics compiten, uno gana y el otro recibe `409 INVITATION_NOT_USABLE`. |
| Un solo código de error `409 INVITATION_NOT_USABLE` para usada/vencida/revocada/desconocida | Todas las formas de "no sirve" parecen iguales por fuera; no se da información de cuál fue la razón. |
| 404 para quien no está vinculado a ese adulto mayor | Coherente con el patrón del sistema (HU-005): no se confirma la existencia del perfil. |
| Límite de tasa en el pedido de invitación | Protege el envío de correo real contra abuso, igual que en HU-002. |
| Designar cuidador principal (`OWNER`) | Da a la familia una figura de referencia con permisos ampliados (ver HU-017), y permite hacer transferencia en caso de que esa persona deje de participar. |

## Estado

Servidor implementado y probado.

## Con qué se conecta

- **HU-005** (la colección de vínculos sobre la que trabaja).
- **HU-017** (la figura del cuidador de confianza/principal con permisos de aprobación ampliados).
- **HU-012** (revocar un vínculo también saca al cuidador de confianza).
