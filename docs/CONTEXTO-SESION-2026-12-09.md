# Contexto de sesión — handoff para otro agente

_Fecha: 2026-12-09. Rama de trabajo: **`dev-kevin`** en `549ebd8` integrada, cabeza en `ba654bc`,
sincronizada con `origin/dev-kevin`. Sesión de coordinación (el Gentleman/ODD). Este documento es el
resumen de handoff: le dice a otro agente dónde está el proyecto, qué se hizo, qué queda pendiente y
qué reglas no se negocian. Las fuentes de verdad son las que se citan en cada sección; este archivo
no las reemplaza._

---

## 1. El proyecto en dos líneas

Plataforma de acompañamiento para adultos mayores: backend Express 4 + MongoDB/Mongoose (TypeScript
estricto, hexagonal por slices verticales) y una app React Native/Expo en `mobile-app/` con dos
binarios sin compartir UI (familiar/cuidador y adulto mayor). **No hay aplicación web: la entrega son
dos APK.** Reglas del repo: `AGENTS.md`. Flujo operativo: `docs/flujo-de-trabajo.md`.

## 2. Estado del repositorio (verificado hoy)

| Rama | Qué tiene |
| --- | --- |
| `dev-kevin` (= trabajo actual) | Todo: `backend/` completo (HU-001 a HU-027 del lado servidor + página `GET /verify-email` de HU-002), `mobile-app/` en construcción (Expo Router, módulos de dosificación/alertas/tareas/citas aún del modelo viejo), `design/` (artboards de ambos flujos), `mockup-de-adulto-mayor/`, `contexto/` (anteproyecto IEEE + generador docx), dossier completo en `docs/dossier-hus/` |
| `origin/prod` | `main` + landing de HU-002 + contratos front + mockups (ya integrado en `dev-kevin` con merge `35bd3aa`) |
| `origin/main` | Backend de Sprints 1–2 integrado por HU (corte `8c1c272`); **no** tiene `mobile-app/` ni el trabajo acumulado de `dev-kevin` |

**Verificación de hoy** (sobre el árbol de `dev-kevin`, sin `MONGO_URL`): `npm run typecheck` verde;
suite **803 casos, 671 pasan, 0 fallan, 132 saltados** (los saltados son los pines contra Mongo real,
25 archivos `*.mongo.test.ts` que corren sólo con `MONGO_URL`). 115 archivos de prueba.

**Base de trabajo:** servicio `mongo` del compose en `127.0.0.1:4301`, replica set `rs0`, base
`mearn_db`. Toda prueba que escriba datos usa prefijo `chk-` y limpia; las bases que sobreviven se
listan/borran con `backend/scripts/drop-chk-dbs.mjs` (por defecto lista; `--apply --only=<regex>`).

## 3. Qué se hizo en esta sesión (9/12/2026)

1. **Cierre de libros ODD** (`aa0011b`): `odd/tasks/anteproyecto-ieee.md` (T3–T7 hechos, commits
   `8cbfcb0`, `7b34e2c`, `d2956e0`) y `odd/tasks/jira-reestructuracion.md` (T5 hecho: Jira
   reestructurado por API, 38 HU canónicas, commits `8d48d65`, `af39397`). `expo-env.d.ts` al
   `.gitignore` (no se commitea: es autogenerado de Expo).
2. **Merge de `origin/prod` a `dev-kevin`** (`35bd3aa`): limpio, 0 conflictos. Trae la página destino
   del correo de HU-002 (`GET /verify-email`), `docs/pantallas-front.md`, `docs/backlog-front.md`,
   `docs/sos-api.md` (HU-028), artboards de `design/` y mockups.
3. **Documentación del estado** (`11b4382`): adenda del 9/12 en `docs/estado-del-proyecto.md`,
   sección «Página destino del enlace (HU-002)» en `docs/auth-api.md`, criterio nuevo de HU-002 en
   `docs/backlog.md`.
4. **Revisión nativa (RDD) — aprobada y quemada** (lineage `review-4f4e451fb73c6f45`): halló una
   tensión informativa en la redacción («página idéntica con o sin token» vs. el aviso de enlace no
   válido). Resuelta en `ba654bc`: sin token la misma página muestra el aviso en lugar del botón; el
   token de la query lo lee el JS al momento del clic y **nunca** se refleja en el cuerpo de la
   respuesta. Segunda revisión del commit `ba654bc` (lineage `review-150b8252d00aff76`):
   **aprobada sin hallazgos**, autoridad quemada.
5. **Constraint de revisión aprendido**: el candidato acumulado de `dev-kevin` (base `56c11a4`,
   ~145 archivos: dossier + diseño + mockups + mobile-app) **excede el presupuesto de contexto de los
   revisores nativos** (`lens_context_budget_exceeded`, terminal). Ese trabajo no puede revisarse
   como un solo candidato: hay que partirlo en commits más chicos encadenados y revisar cada uno
   (`gentle-ai review status --next-transition --base-ref HEAD~1 --committed-only`).

## 4. Reglas que no se negocian

- Rama propia desde `main` (`hu-00X-<slug>`, `fix/…`, `feat/…`, `chore/…`). **Nunca commitear en
  `main` ni en `prod`.** El push a `prod` lo confirma el humano (dispara deploy por SSH).
- Antes de integrar: `npm test` + `npm run typecheck` en verde y criterios de la HU verificados uno
  por uno.
- Un secreto nunca se commitea. Sin `JWT_SECRET` en producción el backend no arranca (a propósito).
- El adulto mayor **nunca** escribe credenciales. Ni una vez.
- Perfil de otro cuidador responde `404`, nunca `403` (un `403` confirma que el id existe).
- Tokens (verificación, reset, pairing, dispositivo) hasheados; el valor en claro sólo en el correo
  o dentro del QR. Evidencia de la Ley 1581 en el servidor.
- Skills de proyecto en `.agents/skills/project/` son **obligatorias y se leen ANTES de tocar el
  código que gobiernan** (13 skills derivadas de las HU).
- Workflow: ODD — documento de feature en `odd/tasks/` con `## Specs` (`S#` verbatim del usuario),
  `## Tasks`, `## Log` con el pedido original verbatim; commits de unidad (~400 líneas) en la rama;
  revisión nativa de cada unidad antes de integrar (RDD activado).

## 5. Pendiente — decisiones del humano (no del agente)

1. **6 decisiones de producto de `docs/propuesta-reestructuracion-jira.md` §6**: PIN de vinculación,
   cuántos adultos por familiar, repetición de actividades, historial tras desvinculación, minutos
   del recordatorio previo, umbral de 30 min de la alerta de omisión.
2. **Integración de `dev-kevin` a `main`** (vía PR): la rama acumula dossier, diseño, mockups,
   `mobile-app/` y backend nuevo. El push/PR es decisión del equipo.
3. **Revisión encadenada** del trabajo acumulado del cliente si se quiere cubierto por RDD (ver el
   constraint de la §3.5).
4. **Los dos APK** siguen siendo la entrega pendiente: no hay build Android todavía.

## 6. Punteros rápidos

| Quiero… | Voy a… |
| --- | --- |
| Estado técnico con fecha de corte | `docs/estado-del-proyecto.md` (corte `8c1c272` + adenda 9/12) |
| Las 38 HU canónicas | `docs/historias-de-usuario.md` (y `docs/backlog.md` con las 30 del backend) |
| Contratos HTTP | `docs/auth-api.md`, `seniors-api.md`, `pairing-api.md`, `activities-api.md`, `logbook-api.md`, `sos-api.md`, `location-api.md`, `error-handling.md` |
| Especificación de pantallas del cliente | `docs/pantallas-front.md` + `docs/backlog-front.md` + `design/<slug>/` |
| Qué se propuso por HU / decisiones | `docs/dossier-hus/` y `odd/tasks/<hu>.md` |
| Cómo se trabaja en este repo | `docs/flujo-de-trabajo.md` + `AGENTS.md` |
