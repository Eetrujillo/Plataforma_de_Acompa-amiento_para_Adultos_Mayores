# HU-005 · Varios familiares por cada adulto mayor

## Resumen

Un mismo adulto mayor puede tener varios familiares vinculados, cada uno con su propia cuenta y permisos equivalentes. La relación entre personas ya no se guarda dentro del perfil: es una colección de vínculos.

## Quién la usa

Los familiares vinculados al adulto mayor.

## Qué problema resuelve y por qué se decidió

El diseño original tenía un solo cuidador por adulto mayor (el campo `caregiverId` dentro del perfil). La realidad familiar es otra: varios hijos o nietos acompañan a la misma persona. El cambio de modelo fue pasar "de un `caregiverId` por perfil a una colección de vínculos" (documento del cambio registrado en `odd/tasks/hu-005-seniors-vinculos.md`). Este documento también cubre el perfil del adulto mayor con su ficha médica (HU-007), que se creó con la misma pieza.

## Cómo está hecho

- **Módulo**: `seniors`.
- **Colección** `seniorlinks` (vínculos): cada documento guarda `seniorId`, `caregiverId`, el rol dentro del vínculo y su estado.
- **Ficha médica** expuesta en su propia ruta (`GET /api/seniors/:id/medical`), separada del perfil público.
- **Repositorio propio** (`SeniorRepositoryPort`): las demás partes del sistema no leen las colecciones de perfiles directamente.

## Decisiones de diseño y su justificación

| Decisión | Por qué |
| --- | --- |
| El vínculo en colección propia; `caregiverId` deja de leerse para autorizar | Una única fuente de verdad: autorizar significa "hay un vínculo activo", no "un campo antiguo". El campo viejo se deja de escribir para no dejar dos verdades. |
| El alta del adulto mayor es en dos pasos (perfil y luego vínculo), sin transacción | Las transacciones de MongoDB exigen un clúster de réplica en todos los entornos; se prefirió una escritura simple con el modo de fallo documentado (ver `00-decisiones-transversales.md`, base de datos). |
| A un ajeno se le responde 404, nunca 403 | Si a quien no está vinculado se le dijera "no tienes permiso" (403), estaríamos confirmando que el adulto mayor existe. Responder 404 ("no existe") no revela nada. |
| La proyección pública del perfil excluye los campos de la ficha médica | Datos del historial clínico solo viajan por su ruta específica, no dentro de la ficha general. |

## Decisiones propias de la HU-007 (perfil del adulto mayor con ficha médica)

Se cubren con el mismo documento porque nacieron de la misma pieza:

- **Sin PIN/contraseña para el adulto mayor**: el perfil no guarda claves ni exige credenciales. El acceso del adulto mayor no es por "login propio" sino por su teléfono vinculado (HU-008/HU-009): una persona mayor no debería manejar contraseñas.
- **Zona horaria por perfil** (por defecto `America/Bogota`): las actividades y la agenda dependen de saber qué hora "de reloj" ve el adulto mayor; la zona es un dato del perfil y no de cada petición.
- **Fábrica única `User.createSenior`**: tanto el alta desde el panel como el canje del dispositivo crean el perfil por el mismo camino, evitando dos formas de crear la misma cosa.
- El **consentimiento del titular** (que el adulto mayor acepte el tratamiento de sus datos) se recoge después, en el canje del dispositivo (HU-009).

## Estado

Servidor implementado y con pruebas. Las pantallas correspondientes pertenecen al cliente móvil.

## Con qué se conecta

- **HU-001**: sin cuenta del familiar no hay quién vincule.
- **HU-011** (red de cuidadores) y **HU-017** (aprobación con cuidador de confianza) construyen sobre esta colección.
- El 404 uniforme por no vinculación es el patrón que copian todos los módulos.
