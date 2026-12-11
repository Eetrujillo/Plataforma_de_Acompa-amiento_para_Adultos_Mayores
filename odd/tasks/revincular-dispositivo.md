# Re-vincular el teléfono sin perder al adulto mayor (HU-008/HU-009/HU-012)

Rama `feat/revincular-dispositivo` desde `main` (que ya tiene la lectura de ubicación desplegada). El
anteproyecto lo exige y el dueño tomó la decisión:

> «**Regeneración por pérdida o daño:** Si el adulto mayor extravía o cambia su teléfono, el familiar
> entra al perfil y pulsa *"Regenerar código QR"*. Esto cierra automáticamente la sesión en el
> dispositivo anterior y genera un nuevo QR para vincular el nuevo teléfono.»

Hoy eso es imposible: `POST /api/pairing/qr` responde **`409 SENIOR_ALREADY_LINKED`** mientras el perfil
esté `LINKED` (`GeneratePairingQr.ts:113-115`), y el único camino es que el familiar adivine que primero
debe desvincular a mano (`DELETE /:id/device`). El adulto mayor que cambia de teléfono queda fuera del
sistema si nadie sabe ese paso.

## Specs

**S1 — Se puede emitir un QR para un perfil ya vinculado.** `POST /api/pairing/qr` deja de responder
`409 SENIOR_ALREADY_LINKED` por estar `LINKED`: emite el código normalmente, invalidando los tokens
anteriores no usados del perfil (la regla de HU-010 ya vigente). El `409` se conserva para el caso que
sí lo merece: un perfil que **no** existe o es ajeno (uniforme, como hoy).

**S2 — El teléfono anterior se desconecta CUANDO el nuevo canjea, no antes.** El canje
(`POST /api/pairing/redeem`) de un token vigente sobre un perfil `LINKED`:
- adopta el nuevo dispositivo, sube `sessionVersion` del adulto mayor —el JWT del teléfono viejo muere
  en el acto, igual que hace hoy la desvinculación (`docs/seniors-api.md:360-378`)—,
- deja el perfil `LINKED`,
- responde la misma sesión que un canje normal.
Hasta que el canje ocurre, el teléfono viejo sigue funcionando: emitir y arrepentirse no deja al adulto
mayor sin dispositivo.

**S3 — El 409 del canje deja de mentir.** Hoy, escanear un QR vigente con el perfil aún `LINKED`
responde `409 SENIOR_ALREADY_LINKED` y la app dice **«Este código ya se usó»** (`situaciones.ts` →
`A_YA_USADO`). Con S2 ese caso ya no existe; el `409` real (token vencido o reemplazado) conserva su
mensaje, que no cambia.

**S4 — El familiar ve el camino sin adivinar.** En la pantalla del QR (P7), un perfil `LINKED` ofrece
**«Vincular un teléfono nuevo»** con un aviso explícito de que el teléfono actual dejará de funcionar en
cuanto el nuevo termine de vincularse. Si el familiar se arrepiente, no pasa nada.

**S5 — La desvinculación a mano sigue existiendo.** `DELETE /:id/device` no cambia: es el camino para
retirar el teléfono **sin** vinculador nuevo (perfil `PENDING`, sin dispositivo).

**S6 — Lo que no se toca.** La vigencia de 24 h, el uso único del token, la invalidación de tokens
anteriores al emitir, el consentimiento del adulto mayor en el canje y la sesión permanente quedan como
están. El replay de recuperación (≤ 15 min desde `usedAt`) sigue igual.

## Tasks

| ID | Specs | Tarea | Ruta | Commit |
| --- | --- | --- | --- | --- |
| T1 | S1, S2, S3, S5, S6 | Backend: emitir sobre `LINKED` y adoptar el dispositivo nuevo en el canje, con `sessionVersion` subiendo en ese acto | worker | `feat(pairing): a new phone replaces the old one when it redeems` |
| T2 | S4 | Cliente: la pantalla del QR ofrece «Vincular un teléfono nuevo» para un perfil vinculado, con el aviso | worker | `feat(pairing): the caregiver links a new phone without guessing` (`891f155`) |

Riesgo: **item 3** (contrato que ya consumen los dos binarios) y **item 2** (seguridad: la adopción de un
dispositivo mueve la sesión del adulto mayor). Se **agrega** comportamiento y no se quita ninguna ruta; el
cambio de `sessionVersion` es el mecanismo que ya existe para la desvinculación, reusado en el mismo
punto. Sin migración de datos.

## Log

**L1** — decisión del dueño, verbatim del cuestionario: *«Permitir emitir sobre vinculado — Emitir el QR
con el perfil vinculado, avisando que el teléfono actual queda desconectado al canjear.»*

**L2** — el dueño pidió además «acabar todo» la brecha del anteproyecto (`odd/tasks/brecha-anteproyecto.md`):
esta ronda es el paso 1; el rol Cuidador y su red es el paso 2 y necesita una decisión de producto sobre
los perfiles que hoy tienen varios familiares vinculados.
