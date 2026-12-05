---
name: ley-1581
description: Cumplimiento de la Ley 1581 de 2012: consentimiento explícito, campos acceptedTermsAt/termsVersion/ipAddress, rechazo HTTP 400 sin consentimiento, y por qué el titular es el adulto mayor. Usar en HU-001, HU-007, HU-009, HU-025 y HU-027.
---

> Recuperado de `25672da:skills/ley-1581.md`. Las rutas que nombra son la estructura objetivo
> del rewrite, todavía no escrita.

# 🛠️ Skill: Cumplimiento Ley 1581 de 2012 (Habeas Data)

## Reglas Obligatorias para Tratamiento de Datos Personales y Sensibles:
1. **Consentimiento Explícito:** Ningún usuario (familiar o adulto mayor) puede completar su registro o vinculación sin que el sistema registre de forma inalterable su aceptación de términos.
2. **Campos de Auditoría requeridos en Base de Datos (Mongoose):**
   - `acceptedTermsAt` (DateTime): Marca de tiempo exacta del momento en que aceptó.
   - `termsVersion` (String): Versión de la política de tratamiento de datos aceptada (ej: `"1.0"`).
   - `ipAddress` (String, opcional): Dirección IP desde donde otorgó el consentimiento.
3. **Conservación limitada a la finalidad:** el dato se guarda solo mientras la finalidad lo exija y se purga después. La ubicación de seguimiento se conserva **30 días**; la de un SOS vive mientras exista la alerta. El plazo informado en el consentimiento y el que aplica el código tienen que ser el mismo, y eso se testea.
4. **Respuesta ante rechazo:** Si el cliente no envía la bandera de aceptación de términos (`acceptedTerms: true`), el backend debe rechazar la solicitud inmediatamente con un **HTTP 400 Bad Request** indicando que el consentimiento es obligatorio.

## Reglas del consentimiento de ubicación (HU-027):

5. **Un dato sin finalidad consentida se BORRA, no se guarda:** el punto de seguimiento (`POST /api/seniors/:id/location`) exige un consentimiento vigente — otorgado y no revocado —; sin él responde `403 LOCATION_CONSENT_REQUIRED` y NO escribe nada. Revocar el consentimiento (`DELETE /api/seniors/:id/location-consent`) BORRA los puntos de seguimiento de ese perfil en la misma operación — la finalidad desapareció y el dato no se conserva «por si acaso» —. La revocación NUNCA toca el vínculo, las actividades, la bitácora ni la alerta: borra el dato de la finalidad retirada, nada más.
6. **La retención es UN solo plazo:** el número de días es UNA constante (`LOCATION_RETENTION_DAYS` en `backend/src/modules/location/domain/locationRetention.ts`); ningún otro lugar del repo la repite, y NINGÚN texto que informe el plazo puede decir un número distinto. Un test (`backend/tests/locationRetentionDoc.test.ts`) lee `docs/location-api.md` y `docs/pairing-api.md` — el consentimiento que el adulto mayor ve al vincular — y exige que el número que dicen sea el de la constante: si el plazo cambia en el código y no se reescribe en los textos, la prueba falla.
7. **La ubicación de una alerta SOS sigue a la alerta:** el `location` de un SOS no es un punto de seguimiento — vive en `sosalerts`, se establece al crear la alerta y muere con ella: ninguna purga ni revocación la toca, porque la finalidad que la justifica es la alerta misma.
8. **La evidencia del consentimiento la arma el SERVIDOR:** `grantedAt` y `revokedAt` salen del reloj del servidor — nunca del cuerpo —, el otorgamiento idempotente CONSERVA el `grantedAt` original (el momento del consentimiento es historia y no se reescribe) y la revocación conserva el `grantedAt` y fija `revokedAt`: revocar no refecha el acto que se revoca.
