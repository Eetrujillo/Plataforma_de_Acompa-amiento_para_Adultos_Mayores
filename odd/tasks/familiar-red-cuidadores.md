# familiar-red-cuidadores · P8 (HU-005 + HU-011 + HU-012) en el binario familiar

Red de cuidadores del perfil: listado de vinculados, invitaciones por correo y su
revocación, cuidador principal y desvincular a un familiar. Sobre los contratos
congelados de `docs/seniors-api.md` (caregivers / invitations /
primary-caregiver / caregivers/:caregiverId) y la especificación de
`docs/pantallas-front.md` § 3 P8 más HU-011/HU-012 de `docs/backlog-front.md`.

## Specs

De la especificación de pantallas (P8):

- **S1** (RF-8.1): «Invitar: correo normalizado; la UI no revela si la cuenta
  existe (202 siempre). El token nunca se muestra ni se loguea.»
- **S2** (RF-8.2): la aceptación de la invitación es del INVITADO con su
  propia sesión (`POST /api/invitations/accept`, otra pieza de pantalla);
  acá no existe ninguna ruta de aceptación con las credenciales del
  invitador.
- **S3** (RF-8.3): «Usado/vencido/revocado/desconocido/ajeno ⇒ un único
  mensaje `409` del contrato» — en esta pieza es la RED la que muestra el
  sobre tal cual: nada se re-escribe (RG-2) y el mensaje típico de la
  sección es el `409 CURRENT_OWNER` del desvincular.
- **S4** (RF-8.4): «Asignar cuidador principal y su revocación con
  confirmación» — tarjeta de confirmación grande, doble toque, y ningún
  control que el servidor rechazaría garantizado (al OWNER no se le ofrece
  desvincular ni asignar; el `409` queda cubierto por el gancho para la
  carrera de concurrencia).
- **S5** (RF-8.5, T3 de P8): «no vinculado ve "no encontrado"» — el
  `404 SENIOR_NOT_FOUND` sube y se muestra con SU mensaje (RG-2).
- **S6** (SN-4): la etiqueta de principal se distingue por TEXTO + FORMA
  («Cuidador principal» en bold+caja contra «Familiar» sin caja), nunca
  sólo color.
- **S7** (RG-4): los cuatro estados de la pantalla, con texto y vacíos
  accionables por listado.
- **S8** (RG-6/SN-2): todo control lleva role+label+hint; mínimo táctil 48.

De HU-012 (desvincular a un familiar):

- **S9**: «DELETE /api/seniors/:id/caregivers/:caregiverId con confirmación
  idéntica a la de revocar; el modal de desvinculación del DISPOSITIVO (P9)
  queda para la siguiente pieza.» Tras el 204 TODO se recarga del servidor.
- **S10** (RF-9.3/P8d): el `409 CURRENT_OWNER` muestra SU mensaje del
  contrato (test del gancho y del adaptador).

## Tasks

| # | Tarea | Specs | Ruta |
| --- | --- | --- | --- |
| T1 | Puerto + adaptador HTTP de la red (caregivers, invitaciones, primary, desvincular) | S1, S3, S5, S10 | `feat` |
| T2 | Gancho `useRedCuidadores` con sus cuatro estados y las cinco acciones | S1, S3, S7, S10 | `feat` |
| T3 | Pantalla P8 (`PantallaRedCuidadores`) con SN-4, RG-6, SN-2 y tarjeta de confirmación | S1, S4, S6, S7, S8, S9 | `feat` |
| T4 | Anclaje: tarjeta del panel (P5) abre la red en `FlujoPanelFamiliar`, `RED` en composición | S2, S9 | `feat` |

## Log

Deuda declarada:

- **D1** (R4 de `docs/backlog-front.md`): la ACEPTACIÓN de la invitación
  llega por correo y necesita App Link para abrir la app del invitado —
  misma precondición pendiente del humano que el deep link de HU-002/HU-004.
  `POST /api/invitations/accept` no se implementa en esta pieza.
- **D2** (P9): el modal de desvinculación del DISPOSITIVO
  (`DELETE /:id/device`, RF-9.1/9.2) es la siguiente pieza; acá no entra.
- **D3** (prueba manual de 40 cm, 100 %/200 %): del teléfono, junto con el
  resto del binario, como en P5/P6/P7.
