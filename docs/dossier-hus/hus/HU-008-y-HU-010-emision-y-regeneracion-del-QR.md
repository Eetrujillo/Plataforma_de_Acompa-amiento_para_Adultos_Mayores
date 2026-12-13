# HU-008 · Emisión del código QR de vinculación  ·  HU-010 · Regenerar el QR

(Estas dos historias comparten la misma pieza de servidor; se explican juntas y aclaran la diferencia entre ambas en las secciones finales.)

## Resumen

El familiar genera un código QR desde el panel. El adulto mayor lo escanea con su teléfono y, en un solo paso, su dispositivo queda conectado a su propio perfil (esa conexión se detalla en HU-009). Regenerar el QR invalida los anteriores sin usar: es la misma ruta.

## Quién las usa

- **HU-008**: el familiar vinculado, que emite el QR y se lo muestra al adulto mayor.
- **HU-010**: el mismo familiar, cuando el código ya no sirve (venció, se perdió, o quiere forzar un nuevo canje).

## Qué problema resuelve y por qué se decidió

Una persona mayor no debería
- crear una cuenta con correo y contraseña,
- teclear largas claves, ni
- escribir identificadores a mano.

Se decidió un**token aleatorio de seguridad** representado como imagen QR que el familiar genera y el adulto mayor solo escanea. La decisión de reemplazar el QR antiguo (derivado del correo, "mal para emitir") por un token criptográfico aleatorio está registrada como corrección del modelo (`odd/tasks/hu-008-qr-vinculacion.md`): un token derivado del correo sería adivinable; uno aleatorio de 32 bytes no.

## Cómo está hecho

- **Módulo**: `pairing` (emparejamiento de dispositivo), creado como módulo nuevo a propósito (no se metió dentro de `auth` ni `seniors`).
- **Ruta**: `POST /api/pairing/qr` (ver `docs/pairing-api.md`).
- **Dos puertos** que el caso de uso usa para no saber cómo se materializan: uno para guardar tokens (`PairingTokenRepositoryPort`) y otro para dibujar el QR (`PairingQrEncoderPort`).
- **Colección** `pairing_tokens` con índice único del hash del token.
- **Escaneo simultáneo**: si dosConsultas simultáneas compiten por canjear el mismo token, el índice único y la escritura condicional resuelven la carrera sin transacciones (ver transversal).

## Decisiones de diseño y su justificación

| Decisión | Por qué |
| --- | --- |
| Token aleatorio de 32 bytes en formato base64url | 256 bits de entropía: no adivinable ni por fuerza bruta razonable. |
| Solo el hash (SHA-256) del token se guarda en base | Si llegara a filtrarse la base, el filtrado no da el token en claro, que es lo único que vale. |
| El token en claro no aparece en la respuesta ni en los logs | "La única copia en claro es la imagen del QR": el ataque de esta pieza es físico (que alguien vea o robe el papel/pantalla donde está el QR), no digital. |
| Falla del codificador → 503 sin invalidar el QR anterior | Un problema al dibujar la imagen no debe romper el vínculo ya funcionando: se validation el nuevo token pero se conserva el anterior. |
| Emitir invalida los anteriores sin usar (es la HU-010) | Evita la confusión de varios QR vivos a la vez; también resetea los intentos de canje del último. |
| Caducidad configurable (`PAIRING_TTL_MINUTES`, 1440 minutos = 24 h por defecto) | Ventanada deliberadamente cómoda: el familiar genera el código durante la visita con el adulto mayor. |
| Sin transacción de base de datos | Se decidió resolver la concurrencia con escrituras condicionales e índices, porque las transacciones exigen un clúster de réplica en todos los entornos, incluso en pruebas (ver transversal). |

## Diferencia entre HU-008 y HU-010

- **HU-008** es la primera emisión del QR: crea el token y su imagen.
- **HU-010** es la reemisión: el mismo endpoint vuelve a generar el token, invalida los anteriores sin usar y devuelve una caducidad real (no un texto fijo). El panel que muestra fecha de vencimiento es de pantallas.

## Estado

Servidor implementado y probado en ambos casos.

## Con qué se conecta

- **HU-009** es el paso siguiente (el canje por parte del teléfono del adulto mayor).
- **HU-012** (desvinculación) invierte el efecto de este canje.
- **HU-005** (vínculos): el canje consulta y usa la colección de vínculos.
