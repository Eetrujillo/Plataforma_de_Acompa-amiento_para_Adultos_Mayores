---
name: activities-hexagonal
description: Reglas del slice de actividades: la actividad cuelga del perfil y no del familiar, la zona horaria la resuelve el servidor contra el timezone del perfil, el título se normaliza antes de contarse, la fecha pasada se avisa y no se rechaza, el estado nace en por aprobar sin transiciones, y la edición reescribe el presente y el futuro sin tocar el pasado ni reemplazar documentos. Usar en HU-013, HU-014, HU-015 y HU-016.
---

# Reglas del slice de actividades (activities) — HU-013

Cómo se modela una actividad y quién decide qué. Se lee antes de escribir código en
`backend/src/modules/activities/` o en cualquier cosa que cree, lea o modifique una actividad.
Gobierna la creación (HU-013); lo que las HUs siguientes agreguen tiene que entrar sin reescribir
estas cinco reglas. El contrato HTTP completo está en `docs/activities-api.md` y los errores en
`docs/error-handling.md`.

## 1. La actividad cuelga del perfil, no del familiar

- Una actividad es del **perfil** (`seniorId`), no de quien la creó. `createdBy` es historia —quién la
  cargó—, no propiedad: si ese familiar se desvincula (HU-012), la actividad sigue ahí y la siguen
  viendo los demás vinculados. Por eso `DELETE /api/seniors/:id/caregivers/:caregiverId` «conserva
  las actividades» sin hacer nada: no hay nada que mover.
- La ruta es `POST /api/seniors/:id/activities`, sub-recurso del perfil. Se declara en
  `backend/src/modules/seniors/infrastructure/seniorRoutes.ts`, al lado de las otras cinco rutas del
  slice de perfiles, con los mismos dos guards: `requireSession` primero y `requireRole('CAREGIVER')`
  después.
- La autorización **no se reimplementa**: se resuelve con `loadAccessibleSenior`
  (`modules/seniors/application/loadAccessibleSenior.ts`), el camino canónico de HU-005, que valida la
  forma del id antes de tocar la base y exige un vínculo `ACTIVE`. Ajeno, inexistente, mal formado y
  el `id` de un `CAREGIVER` responden el mismo `404 SENIOR_NOT_FOUND` («No encontramos ese perfil»,
  sin `details`). Un `403` confirmaría que el id existe.
- El slice `activities` **no** consulta `seniorlinks` ni importa `MongooseSeniorRepository`. Declara
  un puerto angosto —`AccessibleSeniorPort`, con el perfil autorizado y su `timezone`— y el adaptador
  que lo implementa vive en el slice `seniors`. El precedente es `SeniorDevicePort`, declarado en
  `modules/pairing/application/` e implementado en `modules/seniors/infrastructure/`. Dos slices
  leyendo la misma colección de vínculos con dos reglas distintas es cómo se pierde la propiedad.
- **Cualquier** vínculo `ACTIVE` alcanza, sin distinción de `role`. El `OWNER` es una etiqueta, no un
  privilegio (HU-005 S1/S2, HU-011): darle la exclusividad de crear actividades reabriría una decisión
  cerrada. «Dueño del perfil» en el criterio de la HU significa el vínculo, que es donde vive la
  propiedad, no la etiqueta.
- **No se exige `linkStatus: 'LINKED'`.** Un perfil `PENDING` puede tener actividades esperando: el
  criterio pide dueño del perfil, no dispositivo reclamado, y preparar la rutina antes de vincular el
  teléfono es el orden natural del panel. La regla de `profiles-hexagonal` §6 —un perfil `PENDING` no
  es elegible para recolección de datos— habla de recolectar del adulto mayor, no de escribir para él.
  El slice `activities` **nunca** escribe `linkStatus` ni `seniorlinks`.
- El `caregiverId` de `createdBy` **nunca** sale del cuerpo del pedido: lo pone el controlador desde
  la sesión y se lo pasa al caso de uso como parámetro. El caso de uso no conoce `req` ni el body.

## 2. La zona horaria la resuelve el servidor contra el perfil

- El cliente manda **hora de pared sin zona**: `localDateTime`, forma exacta `YYYY-MM-DDTHH:mm`.
  Cualquier otra cosa —`Z`, offset, segundos, sólo fecha— es `400 INVALID_SCHEDULED_AT`. No hay campo
  para elegir zona: la autoridad es el `timezone` IANA del perfil
  (`docs/seniors-api.md` § Zona horaria).
- Se guardan **dos** cosas, siempre juntas: `scheduledAt` (instante UTC, tipo `Date`) y `timezone`
  (snapshot del `timezone` del perfil al crear). El instante ordena la agenda y dispara los
  recordatorios; el snapshot permite volver a mostrar la hora local aunque el perfil cambie de zona
  después, y es lo que HU-014 necesita para repetir a la misma hora del reloj de pared.
- Se guarda `Date`, nunca el texto. Guardar la cadena de hora de pared obliga a resolver la zona en
  cada lectura y hace que dos consultas del mismo día puedan ordenar distinto.
- Una hora de pared que **no existe** en esa zona (el hueco de un cambio de horario) es
  `400 INVALID_SCHEDULED_AT`. Una hora **ambigua** (la que se repite al atrasar el reloj) se resuelve
  en su **primera** ocurrencia y no es error. Las dos reglas están en el contrato: no dependen de
  dónde vive la persona.
- `America/Bogota` es el default del perfil, no una constante de este slice. Escribir
  `-5 * 60` en algún lado es la forma más rápida de romper un perfil que no vive en Colombia.
- La biblioteca es `date-fns` + `date-fns-tz` (skill de proveedor `web-utilities-date-fns`), porque
  la aritmética de zonas a mano es donde viven los errores de un día. `Intl.DateTimeFormat` sirve para
  **validar** la zona y ya se usa en `seniors/domain/seniorProfile.ts` (`isValidTimezone`); no se usa
  para calcular instantes.

## 3. El título se normaliza antes de contarse

- Se normaliza con `collapseSpaces` de `backend/src/shared/domain/text.ts` —la misma regla del nombre
  del perfil— y **después** se cuenta. Un título de 60 caracteres con espacios dobles no es más largo
  que el mismo sin ellos.
- Regla: entre 1 y **60** caracteres tras normalizar. Vacío o sólo espacios es `400 INVALID_TITLE` con
  `details.field: "title"`; pasarse también. No hay un código distinto para cada caso: para el cliente
  el problema es el mismo campo.
- Se cuenta en **puntos de código** (`Array.from(texto).length`), no en bytes ni en unidades UTF-16.
  Un emoji o un acento no son dos caracteres para la persona que escribe.
- Un título que **falta o no es texto también es `400 INVALID_TITLE`**, con `details.field`: el
  precedente es `INVALID_NAME` del alta de perfiles, que cubre el campo ausente, el que no es texto y
  el que no llega al mínimo, los tres con un solo código. `INVALID_BODY` queda para los otros campos:
  el que no es del tipo esperado y el que esta HU no define.
- El título se guarda **ya normalizado** y la respuesta devuelve lo guardado. Guardar el original y
  normalizar al leer hace que el máximo dependa de quién lea.

## 4. La fecha pasada se avisa, no se rechaza

- Si `scheduledAt` es **estrictamente anterior** al reloj del servidor, la actividad se crea igual y
  la respuesta trae `warnings: [{ code: "SCHEDULED_IN_PAST", message: … }]`. No es un `400`.
- La razón es el criterio: la HU dice «**avisa**» para la fecha y «**rechaza**» para los títulos. Y es
  mejor producto: registrar algo que ya ocurrió es legítimo y es histórico que HU-016 tiene que
  conservar.
- La comparación es `<`, no `<=`: agendado exactamente ahora no es pasado.
- Se lee el reloj **una sola vez** por pedido y con reloj inyectable, el mismo mecanismo de los
  límites por ventana. Un pedido no puede crear la actividad con un reloj y advertir con otro, y un
  test no puede depender del reloj de la máquina.
- `warnings` es **siempre** un arreglo: `[]` cuando no hay nada que avisar, nunca ausente y nunca
  `null`. El cliente no tiene que distinguir «no hay advertencias» de «el servidor no las manda», y el
  pin de cuerpo completo compara el sobre entero, incluido el arreglo vacío.
- Una advertencia no cambia el estado ni bloquea la aprobación de HU-017: es información para el
  familiar, no una máquina de estados paralela.

## 5. El estado nace en por aprobar, y las transiciones no son de esta HU

- `status` es enumeración cerrada: `PENDING_APPROVAL | APPROVED | REJECTED`. Los tres valores existen
  desde el modelo porque el criterio de HU-013 ya habla de exclusión hasta la aprobación; el nombre
  sigue la convención del repo (`PENDING|LINKED`, `ACTIVE|REVOKED`).
- HU-013 escribe **sólo** `PENDING_APPROVAL`, siempre, sin excepción y sin mirar la fecha: una
  actividad agendada para ayer también nace por aprobar. El cuerpo del pedido no tiene ningún campo
  que permita pedir otro estado; pedirlo es `400 INVALID_BODY`, no un valor ignorado.
- Las transiciones, quién aprueba —el adulto mayor o el cuidador de confianza—, el rechazo y los
  campos `approvedBy` / `approvedAt` son de **HU-017**. No se agregan acá «para adelantar»: arrastran
  la pregunta de quién es el cuidador de confianza, que es exactamente lo que esa HU tiene que
  decidir.
- Ninguna ruta enumera actividades en esta HU, así que «no aparece en la rutina hasta la aprobación»
  se cumple por construcción. Cuando HU-018 construya la rutina, el filtro es
  `status: 'APPROVED'` —no «todo lo que tenga `scheduledAt` de hoy»—, y queda escrito acá para que no
  se invente después como si fuera un campo más.

## 6. Frontera: lo que este slice todavía no hace

- No hay `GET` ni `DELETE` de actividades, ni listado, ni `Location` en el `201`. Inventar la
  lectura acá adelanta HU-018; el `Location` apuntaría a una ruta que no existe. La única superficie
  de escritura que no es el alta es el `PATCH` de la edición (HU-015), documentado en
  `docs/activities-api.md`.
- No hay borrado (HU-016), ni aprobación (HU-017), ni recordatorios (HU-018), ni notificaciones push.
- Un campo que la HU no define se **rechaza** con `400 INVALID_BODY` y `details.field`, en vez de
  ignorarse: silenciar un `repeat` haría que el panel creyera que la repetición quedó guardada.
- El `PATCH` de la edición no transita estados: no escribe `status` en ninguna ocurrencia, ni siquiera
  para devolverla a `PENDING_APPROVAL`. Las transiciones son de HU-017.
- La edición **no reescribe el pasado**: una ocurrencia de un día local anterior a hoy es historia y no
  se lee para escribir. Y no borra y recrea documentos —los empareja y los actualiza en su lugar—
  porque la marca de cumplimiento de HU-019 cuelga del documento.
- No hay campo de descripción. No lo pide ninguna HU del backlog, y agregarlo sería aditivo y opcional
  cuando exista.

## 7. Estructura del slice

```
backend/src/modules/activities/
  domain/activity.ts               ActivityStatus, la fábrica createActivity (normaliza el título,
  │                                recibe scheduledAt y timezone ya resueltos), isValidTitle,
  │                                SCHEDULED_IN_PAST y el sobre { activity, warnings }
  application/AccessibleSeniorPort.ts   puerto angosto: perfil autorizado + su timezone.
  │                                Lo implementa el slice seniors, nunca al revés
  application/ActivityRepositoryPort.ts puerto de persistencia del slice
  application/CreateActivity.ts    caso de uso: forma del pedido, resolución de la zona, regla de
  │                                fecha pasada con reloj inyectable, validación y escritura
  application/activityMessages.ts  los mensajes de error, en un solo lugar
  infrastructure/MongooseActivityRepository.ts  adaptador sobre la colección `activities`
  infrastructure/ActivityController.ts          HTTP: forma del cuerpo, status y traducción de req
  index.ts                         composición del slice; lo monta el slice `seniors`
```

- El documento vive en `backend/src/shared/models/Activity.ts`, colección `activities`, con índice
  `{ seniorId: 1, scheduledAt: 1 }`: es la consulta que la rutina de HU-018 va a hacer.
- El fake del arnés va en `backend/tests/support/`, al lado de los otros, y se registra en
  `backend/tests/support/registerHarness.ts`. Los tests HTTP usan el servidor Express real del arnés
  (`makeHarness`), no mocks de `req`/`res`.
- Los pins de «no se distingue» —el `404` de un perfil ajeno— comparan el **cuerpo serializado
  completo**, no el status ni el mensaje.
- La ruta se compone en `backend/src/modules/seniors/index.ts` y se monta en `backend/src/app.ts`
  dentro del router de `seniors`: no se agrega un segundo `app.use`, porque la actividad no tiene
  path propio por fuera del perfil.
