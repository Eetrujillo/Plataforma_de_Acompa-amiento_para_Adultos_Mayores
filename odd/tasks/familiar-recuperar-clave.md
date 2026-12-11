# familiar-recuperar-clave · P4 (HU-004) en el binario familiar

Recuperación de contraseña del familiar: pantalla «olvidé mi contraseña» + pantalla «nueva
contraseña», sobre los contratos congelados de `docs/auth-api.md` (§ forgot / reset) y la
especificación de `docs/pantallas-front.md` § 3 P4.

## Specs

 Usuario de la especificación de pantallas (P4):

- **S1** (RF-4.1): «Pantalla "olvidé mi contraseña": mensaje genérico exista o no el correo
  (no difiere por respuesta HTTP visible).»
- **S2** (RF-4.2): «Deep link del reset abre la app, pide la contraseña nueva (input grande)
  y llama y llama al endpoint una sola vez; reusado/vencido ⇒ mensaje único del contrato.»
- **S3** (RF-4.3): «Al éxito: MMKV de sesión vieja limpia (sesiones invalidadas server-side).»
- **S4** (T1): «T1: mensaje genérico idéntico con correo existente e inexistente (test).»
- **S5** (T2): «T2: uso válido fija contraseña y cierra la pantalla (test).»
- **S6** (T3): «T3: segundo uso del enlace = mismo mensaje que vencido (test).»

Del contrato `docs/auth-api.md` (§ restablecimiento):

- **S7**: `POST /api/auth/forgot-password` con `{ email }` → **siempre** `202 { accepted: true }`;
  un correo con formato inválido sigue siendo `400` (`INVALID_EMAIL`) y no consume cupo; el
  cuarto pedido dentro de la ventana responde `429 TOO_MANY_REQUESTS`. `POST
  /api/auth/reset-password` con `{ token, password }` → `200 { reset: true }`; el segundo uso
  del enlace y el vencido responden el **mismo** `400` genérico.
- **S8** (RF-2.1, mismo criterio): contraseña mín. 8 alfanuméricos validada en cliente con la
  misma regla del backend; el cliente ayuda, el backend decide.

Del alcance del tramo:

- **S9** (precondición R4): el deep link del correo hoy NO abre la app (el `APP_URL` no es un
  App Link; decisión del humano pendiente, R3/R4 de `docs/backlog-front.md`). T2/T5 de la
  especificación no se cierran; la pantalla «nueva contraseña» es alcanzable con el token
  inyectado (la misma puerta que dejó abierta `usePendienteVerificacion.canjearEnlace` para P3).

## Tasks

| # | Tarea | Specs | Ruta |
| --- | --- | --- | --- |
| T1 | Puerto + adaptador HTTP de forgot/reset con sus pruebas | S2, S3, S4, S7 | `feat` |
| T2 | Gancho + pantalla «olvidé mi contraseña» con su mensaje genérico | S1, S4, S7 | `feat` |
| T3 | Gancho + pantalla «nueva contraseña» (una sola vez, la regla de la clave, el mensaje único) | S2, S5, S6, S8 | `feat` |
| T4 | Navegación: entrada desde el login y limpieza de la sesión vieja al éxito | S2, S3, S9 | `feat` |
| T5 | Cierre del Log con veredicto por criterio y mutaciones | TODOS las S# | `docs` |

## Log

- **L1** (pedido del humano, verbatim): «ya quedo listo toda la parte del backend ahroa necesito
  terminar todas las oantllas del front revisa que falta en que vamos e inicia»

- **L2** (evidencia de cierre del slice · T5): T1–T4 implementadas en tres commits de unidad —
  `9576264` (T1 puerto/adaptador), `9676735` (T2/T3 ganchos y pantallas), `565d36a` (T4
  navegador) — sobre la rama `chore/scaffold-rn-doble-binario`. Suite completa de
  `mobile`: **617/617 en verde (62 suites)**, `npm run typecheck` 0 errores, `npm run lint` 0.
  Verificación por mutación: retirar el cierre de entrada tras el 400 en `useNuevaClave` pinta
  roja el test pin «un rechazo del contrato cierra la entrada» y quedó restaurado con `git status`
  limpio. Veredictos: **S1** 🔓 pasa (hook: el 202 idéntico con cuenta existente o no, pin en
  `useOlvidoClave.test.tsx`); **S4** ✅ pasa (misma frase del estado «enviado», pinada);
  **S7** ✅ pasa (adaptador: rutas, cuerpos y sobre literal, `recuperarClaveApi.test.ts`);
  **S8** ✅ pasa (UNA frase compartida con el registro, `MENSAJE_CLAVE_LOCAL` exportada);
  **S5/S6** ✅ pasan (éxito cierra la entrada y avisa una vez; reusado=vencido=MISMO 400);
  **S3** ✅ pasa (el éxito limpia la bóveda del cuidador y vuelve al login, pinado contra la
  bóveda real de memoria en `useArranqueRecuperar.test.tsx`); **S2** 🔴: la pantalla «nueva
  contraseña» es alcanzable POR EL TOKEN INYECTADO (`abrirConToken`) — el deep link del correo no
  existe mientras la precondición **R4** de `docs/backlog-front.md` no se decida. Deuda declarada:
  los cuatro estados RG-4 de ambas pantallas están pines; la prueba manual a 40 cm (100 %/200 %) es
  del teléfono, pendiente con el resto del binario.

- **L3** (decisiones del tramo): una llamada al endpoint de reset por entrada, y la entrada se
  cierra también con un 400 del contrato (el enlace es una credencial quemada o vencida: el mismo
  token responde el mismo 400); un fallo de TRANSPORTE deja reintentar porque el enlace puede
  seguir sirviendo. `MENSAJE_CLAVE_LOCAL` pasó a `export const` en `useRegistroFamiliar` para que
  las dos pantallas usen EXACTAMENTE la misma frase (nada duplicado). El token de la pantalla vive
  en el gancho (`token: opciones.token`); el navegador lo inyecta con `abrirConToken`, la misma
  puerta que dejó `canjearEnlace` para P3.

- **L4** (límite de slice): el total del bloque `chore/scaffold-rn-doble-binario` supera las ~400
  líneas como bloque acumulado; este work unit se entregó en tres commits revisables (T1, T2+T3,
  T4) y el resto del front del familiar (P8, P9) seguirá en unidades aparte.
