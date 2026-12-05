# HU-009 · Canje del QR y consentimiento del titular

## Resumen

El adulto mayor escanea con su teléfono el código QR mostrado por el familiar. Con un solo escaneo, su dispositivo queda vinculado a su perfil y recibe una sesión de la aplicación del adulto mayor. Al mismo tiempo registra el consentimiento legal de la persona sobre el uso de esos datos.

## Quién la usa

El adulto mayor, escaneando desde su teléfono. El servidor hace el trabajo.

## Qué problema resuelve y por qué se decidió

Vincular el teléfono del adulto mayor **sin que esa persona tenga credenciales** (correo y contraseña). Se decidió combinar la acción de canje con la recogida del consentimiento de la Ley 1581 en un momento único y físico (la visita del familiar): "sin esta bandera (`acceptedTerms`), el servidor estaría fabricando evidencia de una aceptación" (`odd/tasks/hu-009-canje-qr.md`). Que el adulto mayor esté delante y acepta explicitamente en el momento del canje es lo que hace esa evidencia recluable.

## Cómo está hecho

- **Módulo**: `pairing`.
- **Ruta**: `POST /api/pairing/redeem` (ver `docs/pairing-api.md`).
- **Orden de operaciones del caso de uso**: reclamar el token atómicamente → crear/vincular el perfil → escribir la evidencia del consentimiento junto al vínculo → devolver la sesión del tipo `SENIOR`.
- **Un único escritor del estado del vínculo** (`MongoosePairingSeniorWriter`): ninguna otra módulo cambia el estado del vínculo directamente.

## Decisiones de diseño y su justificación

| Decisión | Por qué |
| --- | --- |
| El reclamo del token es una única escritura condicional | Si dos teléfonos escanearan el QR a la vez (por ejemplo, si el papel fuera replicado), uno gana y los demás reciben 409: no hay doble vínculo. |
| El consentimiento y el vínculo se graban juntos | "Nunca un vínculo sin consentimiento ni un consentimiento sin vínculo": la evidencia legal no puede caminar sola. |
| Intentos fallidos de canje también se bloquean y hay límite por IP | Un QR puede fotografiarse; el sistema limita cuántas veces se puede intentar canjear, tanto por dispositivo como por IP. |
| Respuesta `SENIOR` en la misma llamada | El adulto mayor nunca ve un formulario de configuración: scanear y listo. La sesión resultante se usa para la aplicación del adulto mayor. |

## Estado

Servidor implementado y probado.

## Con qué se conecta

- **HU-008/HU-010** (el QR que se canjea).
- **HU-012** (la desvinculación pasa por el mismo escritor único de `linkStatus`).
- **HU-027** (el consentimiento de ubicación es un permiso separado que se otorga después).
