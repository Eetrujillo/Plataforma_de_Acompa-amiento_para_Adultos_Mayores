# P25 — Colas offline de confirmaciones y de SOS (HU-029 / HU-030)

Ronda sobre `feat/bitacora-front`. Las dos HU son de cliente por diseño: el servidor no sustituye la
cola local ni la persistencia del dispositivo (`docs/backlog.md`, Sprint 2). Hoy hay una confirmación
que **sale directo al servidor** —sin cola, `mobile/src/adulto/rutina/datos/repositorioRutina.ts`— y una
cola de SOS **ya persistida** en el almacén pero sin política: `mobile/src/adulto/sos/datos/colaSos.ts`
declara que «la política completa de cola y backoff es HU-030 y no se anticipa acá (L3)».

## Specs

**S1 — Una confirmación hecha sin red no se pierde.** El toque se guarda en una cola local persistente
con el instante del toque, y se entrega cuando vuelve la conexión. Reiniciar la app no la borra.

**S2 — La cola se vacía en orden y de a una.** Un pedido en vuelo por vez, en el orden en que se
tocaron; la respuesta del servidor es la que manda y la rutina se relee **del servidor** después de
drenar, nunca se parchea a mano.

**S3 — Lo que el servidor rechaza no se reintenta para siempre.** Un `4xx` del contrato retira el ítem
de la cola y muestra **su** mensaje (RG-2): reintentar un `404` o un `400` en bucle esconde el problema.
Una caída de red no retira nada: se reintenta con espera creciente.

**S4 — La alerta SOS no se descarta nunca y no se bloquea detrás de otra.** La cola de SOS sigue
persistida, con el `activatedAt` original del toque y **sin** `location` en el reintento (las
coordenadas no se persisten). El reintento usa espera creciente en vez del intervalo fijo de 15 s, y una
alerta que no se pudo entregar **no impide** que la siguiente salga.

**S5 — Una alerta que quedó fuera de la ventana del contrato se dice, no se borra.** Un ítem con
`activatedAt` de más de 24 h recibe `400 INVALID_ACTIVATED_AT` para siempre: la app deja de reintentarlo,
lo conserva visible como «no enviada» con el mensaje del contrato y no lo borra en silencio. Nunca se
pierde el registro de que hubo una emergencia.

**S6 — Nada sensible en la cola.** Ítems de cola: ids de actividad, instantes y el flag de intención.
Ni credenciales ni tokens: el JWT sigue en el Keystore (RG-3) y la cola no lo copia.

## Tasks

| ID | Specs | Tarea | Ruta | Commit |
| --- | --- | --- | --- | --- |
| T1 | S1, S2, S3, S6 | Cola persistente de confirmaciones (HU-029) en el almacén del adulto mayor: encolar con la hora del toque, drenar en orden con espera creciente, retirar en `4xx` con el mensaje del sobre y releer la rutina del servidor | worker | `feat(rutina): a confirmation made offline is kept and delivered later` |
| T2 | S4, S5, S6 | Política de la cola de SOS (HU-030): espera creciente, independencia entre alertas y la alerta fuera de ventana que se informa sin borrarse | worker | `feat(sos): the alert queue backs off and never drops an emergency` |

Riesgo: cambia el camino de escritura del consentimiento más delicado del binario (la confirmación y la
emergencia) sin tocar el contrato ni el servidor. No hay migración ni concurrencia real —una cola por
dispositivo, un drenado a la vez—, pero **sí** hay pérdida posible de datos del usuario si la cola se
escribe mal: se cubre con pruebas de reinicio (leer la cola de un almacén nuevo) y con la regla de no
borrar nunca un ítem sin respuesta del contrato (`Risk: none` por no haber contrato ni dato del
servidor en juego; el dato del dispositivo se prueba explícitamente).

## Log

**L3** — cierre. Evidencia: `npx jest` en `mobile/` → **1110 casos en verde**; `typecheck` y `lint`
limpios. Commits: `feat(rutina): a confirmation made offline is kept and delivered later` (929dbbd) y
`feat(sos): the alert queue backs off and never drops an emergency`. Decisiones que la spec no
nombraba: sólo `INVALID_ACTIVATED_AT` deja de reintentarse —cualquier otro `4xx` sigue igual que antes—;
tras un `400` la siguiente alerta sale en el acto porque el rechazo es de ESA alerta y no de la red;
tras una caída de red sale después de la espera; el mensaje del sobre se muestra al rechazar y, al
reiniciar, el aviso es una frase del cliente porque la cola sólo guarda instantes y el flag (S6); la
medición de ubicación se usa una sola vez, así que un reintento no la lleva nunca.

**Deuda declarada:** la escala de espera está duplicada en `rutina/colaConfirmaciones.ts` y
`sos/colaSos.ts` —moverla a `compartido/` toca las dos superficies y se dejó para cuando la rama se
parta en slices—; y las pruebas de dispositivo (modo avión, app cerrada y reiniciada, doze del SoC)
quedan como deuda manual, no medidas.

**L1** — pedido del humano, verbatim:

> trabaja en oreden todo lo que este pendiente hay que que terminar pero ten en cuenta cono estamos trabajando

**L2** — decisiones de esta ronda: la espera creciente sustituye al intervalo fijo de 15 s de `colaSos`
(que HU-030 deja explícitamente abierto) y se comparte entre las dos colas; una alerta fuera de la
ventana de 24 h **no** se borra —decisión de producto—, se informa y deja de reintentarse, porque el
registro de una emergencia es lo último que un cliente puede tirar. El drenado de SOS no espera a que la
anterior salga: RF-14.5 pide que la emergencia nunca dependa de otra.
