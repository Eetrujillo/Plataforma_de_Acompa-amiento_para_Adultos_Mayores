---
name: soft-delete
description: "Reglas del retiro suave de un registro con historia —retirar una actividad: cuándo se retira y cuándo se borra en duro—: el retiro escribe `deletedAt` (reloj del servidor, una sola lectura por pedido) y `deletedBy` (la sesión, nunca el cuerpo), la frontera es el día local del snapshot y no el instante, la rutina y el listado filtran `deletedAt: null` mientras la resolución por id no filtra para que el reintento sea idempotente, y el `204` de un reintento es idempotente por el precedente de HU-012. Usar en HU-016 y en toda HU que deje de mostrar un registro que alguna vez fue verdad."
---

# Retiro suave — HU-016

Cómo se saca un registro de la rutina sin perderlo. Se lee **después** de `activities-hexagonal` y
`activities-scheduler`, que siguen mandando sobre la actividad y su serie, y antes de tocar `deletedAt`,
`deletedBy` o cualquier `deleteMany`. Este archivo no repite esas reglas: agrega las que sólo existen
cuando un registro deja de mostrarse. Si algo de acá contradice alguna de las dos, ganan ellas.

## 1. Cuándo retirar y cuándo borrar en duro

Son dos operaciones distintas y la decisión se escribe en la HU, no se improvisa por tabla:

- **Retirar** — el registro tiene valor histórico o de auditoría. El familiar borra una actividad de la
  rutina y el historial del adulto mayor no puede desaparecer: el pasado es lo que va a leer
  HU-019/HU-022 para el avance y el cumplimiento. Se marca y se conserva.
- **Borrar en duro** — el registro **nunca fue verdad**, o es un dato de prueba. El caso del slice es el
  excedente de una edición de serie (HU-015): una ocurrencia que deja de pertenecer al plan porque esa
  ocurrencia nunca ocurrió. Un documento así no tiene nada que auditar.

En el mismo slice conviven las dos clases de baja y no se confunden: retirar es de HU-016, borrar el
excedente de una edición es de HU-015. Si una HU no dice cuál de las dos, no se elige por comodidad: se
pregunta.

## 2. Las dos columnas

- `deletedAt` — el instante del retiro, con el **reloj del servidor leído una sola vez por pedido**. Es
  también el sello de esa escritura y el mismo que la frontera de día del plan: un pedido no puede
  retirar con dos «ahora».
- `deletedBy` — la **sesión**, nunca el cuerpo del pedido. Es la misma regla del `createdBy` de
  `activities-hexagonal` §6: el autor sale de la sesión y el cliente no lo elige.

Las dos son **opcionales, sin `default` y sin `required`** en el modelo. Un documento anterior a la HU
no las tiene, y eso **significa «vivo»**: no hay migración, no hay backfill y no aparece un campo que
todo documento viejo esté obligado a tener. Un `default: null` convertiría «vivo» en dos formas de
decir lo mismo y obligaría a backfillear el pasado.

## 3. La frontera es el día, no el instante

- Se retiran las ocurrencias cuya **fecha local** —leída en el `timezone` guardado en la propia
  ocurrencia, el snapshot, y no en la zona actual del perfil— es **hoy o posterior**. Lo anterior a hoy
  no se toca: es el historial.
- El día y no el instante por la misma razón que en la edición: el día es la unidad en que el adulto
  mayor vive la rutina, y una tarea de hoy ya cumplida tiene que poder salir de la rutina sin perder su
  documento. Dos definiciones de «presente» en el mismo slice es la divergencia que nadie revisa hasta
  que un test falla por un día.
- Retirar es **dejar de mirar hacia adelante**: lo pasado se conserva, y por eso el retiro nunca es un
  borrado aunque la pantalla diga «eliminar».
- Una serie entera en el pasado no es un error: no hay nada que retirar y la respuesta es igual el éxito
  de §5. Lo que se quería —que no aparezca más— ya está.

## 4. Qué lecturas filtran y cuáles no

- **Sí filtran `deletedAt: null`**: la rutina del adulto mayor (HU-018) y el listado. Es la garantía de
  que nada de hoy en adelante queda visible para el cliente, que es lo que el servidor promete mientras
  los recordatorios locales son de la app.
- **La resolución por id no filtra**, y es a propósito: el `DELETE` necesita encontrar una ocurrencia
  ya retirada para responder otro `204` en el reintento. Si filtrara, el reintento sería un `404` —un
  error para el panel cuando el estado ya es el que pidió—.
- **La lectura de la serie para editar no filtra**, y la resolución por id tampoco. La edición necesita
  ver que la serie está retirada para negarse **en bloque** con `404`: si filtrara, editar una ocurrencia
  pasada que quedó viva resucitaría la serie. Filtrar es de la rutina y del listado.
- `deletedAt: null` y no `{ $ne: null }`: en Mongo el primero **también matchea los documentos que no
  tienen el campo**, que son todos los anteriores a la HU. El segundo los deja fuera y la rutina
  aparece vacía en los documentos viejos.

## 5. El `204` idempotente, y por qué no un `409`

- El retiro responde `204` **sin cuerpo**: no hay recurso que devolver, porque para la API el registro
  dejó de existir.
- Reintentar es **otro `204` sin efectos nuevos**. La escritura es una sola y condicional
  (`deletedAt: { $exists: false }`), así que la marca se escribe una vez y no se reescribe ni con otro
  reloj ni con otra sesión. El filtro es del adaptador, no del plan: el plan puede no pedir lo retirado,
  pero el adaptador tiene que impedir la reescritura por su cuenta.
- No un `409`: el precedente es del slice `seniors` (HU-012: reintentar sobre lo ya revocado es otro
  `204`). Un `409` obligaría al panel a tratar el reintento como error cuando el estado ya es el que
  pidió, y un doble tap en el celular no es un conflicto de negocio.

## 6. Prohibido

- `deleteMany` sobre documentos con historia. Un borrado no se reconstruye y la auditoría se pierde
  entera; el borrado en duro sólo alcanza lo que nunca fue verdad (§1).
- Borrar sin marca de auditoría. Si el registro se va a conservar, se conserva con **quién** y **cuándo**;
  un flag sin `deletedBy` no responde la pregunta que la auditoría hace.
- Filtrar por `deletedAt` con `{ $ne: null }`, por la razón de §4: deja fuera los documentos anteriores a
  la HU, que son los más viejos y justamente los que más historia tienen.
- Cambiar `status` al retirar. Las transiciones son de HU-017 y el retiro no es una de ellas.

## 7. Qué NO se toca al retirar

- `status`, en ninguna ocurrencia: ni a `REJECTED` ni a un cuarto valor «eliminada».
- El `timezone` snapshot ni los instantes: `scheduledAt` sigue siendo el que se resolvió al crear, y la
  frontera de día se juzga contra ese snapshot, no contra la zona actual del perfil.
- El `id` ni el documento: se marca en su lugar. La marca de cumplimiento de HU-019 cuelga de ese
  documento y tiene que sobrevivir al retiro.
- Los recordatorios locales: son de HU-018 y viven en el dispositivo. El servidor cumple su parte
  garantizando que ninguna ocurrencia de hoy en adelante quede visible.

## 8. Estructura del slice

Base: `activities-hexagonal` §7. Esta HU **no** agrega un slice ni un puerto nuevo: agrega una ruta, un
caso de uso, una función de dominio y un método en el puerto existente.

```
backend/src/modules/activities/
  domain/retirement.ts                  + `planRetirement`: los ids de hoy en adelante, con la fecha
  │                                       local leída en el snapshot de cada ocurrencia, sin los ya
  │                                       retirados
  application/RetireActivity.ts         + perfil → actividad → reloj (una lectura) → serie → plan →
  │                                       una escritura; sin cuerpo de respuesta
  application/ActivityRepositoryPort.ts + `retire(ids, { deletedAt, deletedBy })` y `findById` que
  │                                       devuelve también las retiradas
  infrastructure/ActivityController.ts  + `204` sin cuerpo; el `404` lo arma el caso de uso
  infrastructure/MongooseActivityRepository.ts
                                        + `updateMany` condicional con `deletedAt: { $exists: false }` y
                                          `timestamps: false`; `listSeries` no filtra, devuelve
                                          también las retiradas
backend/src/shared/models/Activity.ts   + `deletedAt` y `deletedBy` opcionales, sin `default`
```

- El contrato documentado —la ruta, la frontera de día, el `204` idempotente, los dos errores reusados y
  qué no se toca— vive en `docs/activities-api.md` (sección «Retirar una actividad — HU-016») y en
  `docs/error-handling.md`. Esta skill manda sobre el **cómo**; el contrato, sobre la **forma**.
- Los tests son de comportamiento y por criterio: el dominio con la frontera de día, el caso de uso con
  dobles, el HTTP real del arnés (`makeHarness`) con el reloj inyectable y la persistencia contra Mongo
  real —las dos marcas, el filtro de idempotencia y qué lee cada consulta—. El pin de persistencia corre
  contra una base `chk-` y se saltea entero sin `MONGO_URL`.
