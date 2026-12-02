# HU-018 · Rutina del día del adulto mayor (P11)

Primera pantalla al abrir el binario senior: solo las actividades de hoy, en orden de hora, con su
estado y recordatorios locales. Rama `hu-018-rutina-dia`, desde `chore/scaffold-rn-doble-binario`.

## Specs

- **S1.** Lista **solo** las de hoy, en el orden de hora que manda el servidor. Contrato:
  `GET /api/seniors/:id/activities?date=YYYY-MM-DD` con `Authorization: Bearer <jwt>` de rol
  `SENIOR`; sin `date`, el servidor resuelve *"el hoy del perfil, resuelto en su timezone"*
  (`docs/activities-api.md`). El cliente **no** recalcula el día ni la hora (RG-5).
- **S2.** Vacío con texto exacto: **"Hoy no tienes actividades"**. Fuente: `senior-ui-wcag` §5 y
  RF-11.1.
- **S3.** Los estados se distinguen por **texto + ícono + forma**, nunca solo por color (SN-4).
- **S4.** Recordatorio local a la hora exacta de cada actividad y **segundo aviso a los 10 min** si
  sigue pendiente; ambos programados en el dispositivo y funcionando sin red (RF-11.3).
- **S5.** Permiso de **alarmas exactas** de Android 12+ pedido y verificado (RF-11.4).
- **S6.** La agenda abre desde el almacenamiento local y revalida después (RF-11.5, SN-13).
- **S7.** Los 4 estados de pantalla declarados y testeados: carga con texto, vacío con texto
  accionable, error con **una sola** salida, éxito (RG-4).
- **S8.** `accessibilityRole` + `accessibilityLabel` + `accessibilityHint` en todo control (RG-6).
- **S9.** Cuerpo ≥ 20, títulos ≥ 28, `allowFontScaling` activo, táctiles ≥ 48×48 con ≥ 8 px de
  separación, contraste AA medido, rojo solo del SOS (SN-1, SN-2, SN-3, SN-9).
- **S10.** Es la pantalla inicial del binario (SN-12): ninguna otra ruta se abre sola.
- **S11.** La banda fija del SOS se reserva en el layout, pero **el botón SOS es de P14 (HU-024)**:
  esta pantalla no puede declarar SN-10 cumplida hasta que P14 exista.
- **S12.** Toda frase dice qué hacer, ≤ 8 palabras, español neutro, sin códigos ni ids (RG-1,
  RG-2, SN-14).

### Deuda técnica declarada (no es un criterio verde)

RF-11.2 pide **tres** estados (Pendiente / Completada / Vencida) y el contrato no puede portarlos:
la enumeración es `PENDING_APPROVAL | APPROVED | REJECTED` y la rutina devuelve **solo**
`status: 'APPROVED'` (`docs/activities-api.md:33`, `:322`, `:500`); no existe `completedAt` ni
estado "cumplida" (eso es HU-019, backend ❌). Consecuencia:

- **Alcanzables hoy:** "Para hoy" (aprobada, hora futura) y "Vencida" (aprobada, hora ya pasada).
- **"Cumplida" queda declarada en el componente pero no alcanzable**, detrás de una constante
  nombrada, hasta que el backend exponga el estado de cumplimiento.
- **RF-11.2 no se cierra** y la pantalla no se declara aprobada. Se registra como "requiere cambio
  de back" (R4) en `docs/backlog-front.md`. Decisión del humano, literal: *"déjalo como deuda
  técnica para que lo resuelva la otra sesión… deja claro que antes de iniciar eso se debe arreglar
  esa parte."*

## Tasks

| ID | Tarea | Specs | Ruta | Commit |
| --- | --- | --- | --- | --- |
| T1 | Puerto + adaptador del contrato de rutina y cache local | S1 S6 | `mobile/src/adulto/rutina/datos/` | `5ce92a1` |
| T2 | Mapeo de estado de actividad (2 alcanzables + 1 declarado) | S3 + deuda | `mobile/src/adulto/rutina/dominio/` | `5ce92a1` |
| T3 | Pantalla con sus 4 estados y banda SOS reservada | S2 S7 S10 S11 | `mobile/src/adulto/rutina/ui/` | `30d122a` |
| T4 | Tarjeta de actividad accesible (48×48, roles, hints) | S8 S9 | `mobile/src/adulto/rutina/ui/` | `30d122a` |
| T5 | Recordatorios locales + permiso de alarmas exactas | S4 S5 | `mobile/src/adulto/rutina/recordatorios/` | en curso |
| T6 | Tests de los criterios T1–T4 de P11 §4 | S1..S9 | `mobile/src/adulto/rutina/__tests__/` | `30d122a` |
| T7 | Veredicto criterio por criterio en este documento | S1..S12 | este archivo | pendiente |

### Tramos y forma de entrega (revisión)

La rama `chore/scaffold-rn-doble-binario` acumula ~6.600 líneas autoradas desde `origin/main`,
repartidas en commits por unidad revisable. El andamiaje lo exige declarar el corte, porque una
rama de ese tamaño no entra de una sola vez en el presupuesto de ninguna revisión:

1. `6cc0b05` — andamiaje F2 + mitad compartida (almacén, HTTP, config, tema, esqueleto del familiar).
2. `5ce92a1` — P11, mitad de datos y dominio + sus tests (S1, S3, S6, deuda R4-1).
3. `30d122a` — P11, pantalla, navegador y composición + los tests de accesibilidad (S2, S7-S12).
4. T5 (recordatorios) va en su propio commit cuando cierre.

Forma de entrega: **PR encadenado**, uno por tramo, con `main` como base y sin incluir `backend/`.
La rama no se pushea ni se abre el PR sin decisión explícita del humano (regla de publicación).

Dos defectos de entorno que costaron el arranque y quedan registrados porque no son del producto:

- `npm` prefiere IPv6 y la ruta IPv6 de esta máquina está caída: todo install necesita
  `NODE_OPTIONS=--dns-result-order=ipv4first`, si no falla con `ENETUNREACH`.
- `jest.setup.js` mockeaba `react-native/Libraries/Animated/NativeAnimatedHelper`, ruta que React
  Native 0.88 ya no trae; con el resolver del preset eso tumbaba las 8 suites al cargar (`Tests: 0`).
  Un mock de ruta de librería no es la forma de doblar un módulo nativo: se inyecta por puerto.

## Log

- **L1.** Pedido del humano, literal: *"Arranca por HU-018 (rutina del día): es la primera pantalla
  al abrir y es la que desbloquea las demás. Propón el plan de tareas antes de escribir la primera
  línea."*
- **L2.** Orden de prioridad que fijó el humano, literal: *"Prioridad de orden: P11 rutina (entrada
  al abrir, SN-12), P12 confirmar+deshacer, P15 tarjeta médica, P13 botón Llamar, P14 SOS, y solo
  después el vínculo P10."*
- **L3.** Decisión del humano sobre los estados faltantes, literal: *"entonces por el momento lo que
  me comentas es que solo hay un estado bueno entonces deja como deuda técnica par que lo resuelva
  la otras session en la rpoxima mando arreglas eso aun que deja claro que antes de inicar eso se
  debe de arreglar esa parte por que la verdad no se como lo manejo"*.
- **L4.** Pre-flight: la rutina **sí** existe en `main` (HU-017 integrada en `5dedd8a`,
  `backend/src/modules/activities/application/ListRoutine.ts`); `docs/estado-del-proyecto.md` está
  atrasado y manda git (F4).
