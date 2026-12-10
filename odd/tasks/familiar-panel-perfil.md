# Binario FAMILIAR · tramo B: panel dual y alta de perfil (P5, P6)

Segundo tramo del binario FAMILIAR. Con la sesión del cuidador abierta (tramo A,
`odd/tasks/familiar-sesion-cuidador.md`), este tramo entrega **la lista de adultos mayores** y **el
alta de uno**: sin un perfil creado no hay QR que emitir, así que es el eslabón que habilita el
tramo C y, con él, el primer end-to-end real del producto.

- **Rama**: `chore/scaffold-rn-doble-binario` (worktree `.worktrees/adulto-mayor`).
- **Contratos congelados**: `docs/seniors-api.md` (`POST /api/seniors`, `GET /api/seniors`,
  `GET /api/seniors/:id`), `docs/pantallas-front.md` §3 (P5, P6).
- **Artboards**: `design/cuidador-flujo/hu-005-panel-familiar.html`,
  `hu-007-ficha-medica.html`.
- **Estado**: abierto.

---

## Specs

### Panel (P5 · criterios literales de `docs/pantallas-front.md:180`)

**S1** — «la lista llama al contrato y muestra los vinculados». `GET /api/seniors` devuelve **sólo**
los perfiles con vínculo `ACTIVE`, del más reciente al más antiguo, y el cliente **no** reordena ni
filtra: el orden es del servidor. Una lista vacía es `{ "seniors": [] }` y es `200`, no un error.

**S2** — «404 de un id ajeno se traduce a texto "no encontrado"»: si el panel refresca el detalle de
un perfil que ya no está vinculado, `SENIOR_NOT_FOUND` se muestra como «No encontramos ese perfil»,
nunca como un `403` ni como un volcado del sobre.

**S3** — **El panel vacío tiene texto propio y es decisión de este tramo** (el contrato no lo define).
No dice «no hay datos»: dice qué hacer — crear el perfil del adulto mayor al que va a acompañar. Un
adulto mayor sin perfil no puede vincular su teléfono, y el panel es donde eso se resuelve.

**S4** — **El panel no inventa datos que el contrato no da.** `GET /api/seniors` devuelve
`{ id, fullName, timezone, linkStatus, createdAt }`: no hay conteo de actividades, ni «progreso del
día», ni estado de SOS en esa respuesta. Lo que el artboard dibuja de más se entrega **cuando exista
su contrato** (bitácora y avance son HU-022), no con números inventados en el cliente.

### Alta de perfil (P6 · `docs/pantallas-front.md:194`)

**S5** — «crear perfil ⇒ 201 del contrato y aparece en P5». El alta responde la proyección pública
(`id`, `fullName`, `timezone`, `linkStatus: 'PENDING'`, `createdAt`), así que el perfil recién creado
**nace pendiente de vínculo**: se muestra con ese estado, no como vinculado. Al volver al panel, el
perfil nuevo está en la lista (se recarga contra el servidor, no se agrega a mano).

**S6** — «enum cerrado: un valor fuera del enum no sale». `bloodType` es `A+ A- B+ B- AB+ AB- O+ O-`
y el grupo sanguíneo se elige de una lista cerrada: un valor fuera del enum **no se puede enviar**.
Los arreglos (`allergies`, `conditions`, `medications`) tienen tope de 20 ítems de 80 caracteres, y
la validación del cliente no reemplaza la del servidor: un `400` se muestra con su mensaje.

**S7** — «no existe campo PIN (inspección de formulario + test)». El alta no tiene PIN, ni contraseña,
ni ningún campo de credencial del adulto mayor: se pina con un test que recorre el formulario.

**S8** — **La zona horaria se elige, no se adivina.** `timezone` es opcional y el servidor cae a
`America/Bogota` cuando falta, pero una zona **inválida** es `400 INVALID_TIMEZONE` y no cae en
silencio. El cliente ofrece la zona del perfil con Bogotá por defecto, y si el servidor rechaza no
guarda nada ni «corrige» por su cuenta.

**S9** — **El alta es sólo creación.** El contrato no tiene `PUT`/`PATCH /api/seniors/:id`: editar el
perfil o la ficha médica **no** se implementa acá ni se simula con un segundo `POST`. Queda como
cambio de contrato pendiente, declarado.

### Transversal

**S10** — **Cuatro estados por pantalla (RG-4) y accesibilidad en todo control (RG-6)**: carga con
texto, vacío con texto accionable, error con **una sola** salida, y éxito. Todo control lleva
`accessibilityRole`, `accessibilityLabel` y `accessibilityHint`, con contraste AA.

**S11** — **Cero credenciales del adulto mayor y cero PIN**, y el binario familiar sigue sin importar
nada de `src/adulto/` (F2): lo compartido vive en `src/compartido/`.

**S12** — **Un `401` en el panel cierra la sesión y vuelve al login** (la bóveda se limpia), en vez de
mostrar una lista vacía que parezca «no tenés adultos mayores».

---

## Tasks

| ID | Qué | Specs | Ruta | Estado |
| --- | --- | --- | --- | --- |
| T1 | Puerto + adaptador de perfiles: listar, obtener, crear | S1, S2, S5, S8 | `mobile/src/familiar/perfiles/datos/` | `puertoPerfiles.ts` (proyección pública S4, enum cerrado S6, `PuertoPerfiles` de tres métodos S9) + `perfilesApi.ts`; 13 tests: orden del servidor AS-IS, vacío 200 éxito, 404 del detalle con SU mensaje, cuerpo exacto sin `caregiverId` ni credencial, zona tal cual |
| T2 | Panel con sus cuatro estados y el vacío accionable | S1, S2, S3, S4, S10, S12 | `mobile/src/familiar/perfiles/ui/` | `usePanelPerfiles.ts` (19 tests incl. sesionVencida S12, refresco del vínculo y 404 S2) + `PantallaPanelFamiliar.tsx` (13 tests: cuatro estados RG-4, vacío accionable S3, sin métricas inventadas S4, un solo control en error, a11y y AA) |
| T3 | Formulario de alta con enums cerrados, zona horaria y sin PIN | S5, S6, S7, S8, S9, S10 | `mobile/src/familiar/perfiles/ui/` | `useAltaPerfil.ts` (16 tests) + `PantallaAltaPerfil.tsx` (21 tests): grupo de la enumeración de 8 chips, listas con tope 20×80 también en el cliente, zona cerrada con Bogotá por defecto y 400 con SU mensaje junto al campo; el recorrido completo del formulario no halla PIN/clave/contraseña/credencial (S7) |
| T4 | Navegador: panel ⇄ alta, y el perfil nuevo aparece al volver | S5, S12 | `mobile/src/familiar/navegador/` | `FlujoPanelFamiliar.tsx` (4 tests: el regreso RECARGA contra el servidor, el 401 avisa) + `composicion.ts` (`PERFILES`) + `RaizFamiliar.tsx` + `cerrarSesionYVolverAlLogin` en `useArranqueFamiliar.ts` (S12: limpia la bóveda y va al login) |
| T5 | Tests de los criterios de P5 y P6 | S1..S12 | `mobile/src/familiar/**/__tests__/` | 74 tests nuevos (del repositorio: 372 en verde), `npm run typecheck` y `npm run lint` en 0; sin device: las pruebas del teléfono y el TalkBack del protocolo siguen abiertas al deploy |

---

## Log

**L1** — pedido del humano, verbatim:

> dale crear todas las interases de ambas app y luego unimos el back pero antes es mejor asi o como
> seria mejor? antes de inicar responde

> vale entonces dale

> dale hay otra en este momento dale pero tene en cuenta que esta realizando la HU 21

**L2** — decisiones de este tramo: el panel vacío dice qué hacer (S3) y no muestra métricas que el
contrato no expone (S4); la zona horaria se elige explícitamente y nunca se corrige en silencio (S8);
la edición de perfil y ficha médica **no** se implementa porque no hay contrato (S9).

**L3** — coordinación con la sesión que hace HU-021 (bitácora): su escritura es sólo `CAREGIVER` y la
**lectura** de HU-022 irá con `requireAnyRole([CAREGIVER, SENIOR])`, así que el panel del adulto mayor
va a poder mostrar las notas cuando ese tramo exista. El cambio de `GET /:id/medical` para `SENIOR`
sigue sin dueño y es de esta sesión (R3), fuera de este tramo.

**L4** — tramo B construido (T1-T5): puerto y adaptador de perfiles sobre `docs/seniors-api.md`
(reutilizando el cliente HTTP compartido y el patrón del adaptador de auth); panel P5 con sus cuatro
estados (carga con texto, vacío accionable, error con UNA salida, éxito), la lista vacía dice qué
hacer (S3) y las tarjetas muestran SÓLO la proyección pública (S4): nombre, estado de vínculo traducido
(`Pendiente de vincular`/`Vinculado`) y zona; el alta P6 con grupo sanguíneo de 8 chips, tres listas con
tope 20×80 y contacto de emergencia, zona horaria cerrada con Bogotá por defecto (S8), y CERO credenciales
— el recorrido del formulario no halla PIN, clave ni contraseña (S7). El regreso del alta remonta el panel
y RECARGA contra el servidor (S5, nada agregado a mano). Un 401 cierra la sesión y vuelve al login (S12).
Total: 372 tests en verde (74 nuevos de este tramo), `npm run typecheck` y `npm run lint` en 0.

**L5** — deuda declarada de este tramo: (1) nada corrió contra un backend vivo — todo son dobles en
memoria sobre el cliente HTTP, como el resto del binario; (2) no hay Android: sin device ni SDK, ni
contraste ni TalkBack medidos en dispositivo (el contraste AA va medido sobre la paleta real en los
tests, S10); (3) el listado cerrado de zonas de S8 es una decisión de cliente que el contrato no define
(con Bogotá primero, verificadas contra la base IANA del runtime); ampliarla no exige tocar el
adaptador; (4) el lint no impone F2 en dirección familiar→adulto (la regla es solo adulto→familiar); este
tramo no importa nada de `src/adulto/`, verificado por lectura; (5) la edición de perfil y ficha médica
sigue SIN contrato (S9, pendiente de HU-012/HU-025), y el pin del S9 es la forma del puerto: tres
métodos, y nada más.
