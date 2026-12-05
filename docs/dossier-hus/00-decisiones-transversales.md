# Decisiones transversales del proyecto

Estas decisiones no pertenecen a una sola historia de usuario: son las reglas de la casa que hacen que las 28 HUs se entiendan entre sí. Cada una cita los documentos internos donde se debate y se prueba.

## 1. Arquitectura: sectores verticales sobre una arquitectura hexagonal

**Qué se eligió**: el servidor se organiza en módulos por dominio (auth, seniors, pairing, activities, logbook, sos, location, device), y cada módulo se divide en tres capas:

- `domain/`: las reglas de negocio puras. No importa Express, Mongoose ni librerías externas.
- `application/`: los casos de uso (las acciones del sistema). Reciben las dependencias por **puertos** (interfaces).
- `infrastructure/`: los adaptadores que implementan los puertos:.repositories MongoDB, envío de correo, firma de tokens, codificador del código QR.

**Por qué**: los adaptadores se instancian solo en el "root de composición" (`backend/src/server.ts`), de modo que ni el dominio ni los casos de uso conocen la tecnología. Las consecuencias prácticas que se pagan como valor:

- Las pruebas del dominio y de los casos de uso no usan red ni base de datos: son rápidas y deterministas, con relojes congelados y repositorios de memoria.
- Cambiar una tecnología (el lector del QR, el notificador, la base) no reescribe el negocio.
- Un módulo vecino se cruza por un "puerto angosto" (por ejemplo `AccessibleSeniorPort` que responde "¿qué puede hacer este actor?"), nunca leyendo las colecciones del vecino (`odd/tasks/hu-017-aprobar-actividad.md`).

## 2. Base de datos: MongoDB con Mongoose, y escrituras condicionales en lugar de transacciones

**Qué se eligió**: MongoDB 7 con Mongoose, y clúster de única réplica (`rs0`) en el entorno de producción embebido (Docker Compose), porque la configuración de base de datos de Prisma no tiene conector para MongoDB en su versión actual por lo que se descartó Prisma (ver `docs/backlog.md`).

**Por qué las transacciones son raras en este proyecto**: los casos de concurrencia (dos canjes del mismo QR, dos revocaciones simultáneas, dos alertas SOS al mismo senior) se cierran con **escrituras condicionales atómicas** (el filtro del `updateOne` incluye el estado esperado) y con **índices únicos parciales** ("exigiría clúster de réplica en todos los entornos de prueba", `odd/tasks/hu-008-qr-vinculacion.md`). Cuando el filtro no puede resolverlo, la excepción del índice único se traduce en el 409 del contrato. El coste de esta decisión es que el modo de fallo se documenta caso a caso (la alta en dos pasos del perfil sin transacción, por ejemplo), y ese documento es la garantía de que nadie lo olvide.

## 3. Errores: un catálogo único, respuestas uniformes y sin revelación

**Qué se eligió**: todo error de la API responde con la misma forma: `{ error: { code, message, details } }`, con un identificador de solicitud (`X-Request-Id`) para trazabilidad (`docs/error-handling.md`).

**Por qué**:

- El catálogo de ~49 códigos estables (`docs/estado-del-proyecto.md`) convierte el manejo de errores en un contrato: el cliente puede decidir por código y no parseando textos.
- Los errores internos no operativos se enmascaran como `500 INTERNAL_ERROR` genérico: un fallo de la base no revela su mensaje crudo al cliente.
- Los errores de "no está" vs. "no te corresponde" se tiparon deliberadamente: **404 para quien no está vinculado** (no se confirma que el recurso existe), 403 solo cuando el actor está vinculado y el permiso especifico es más fino (por ejemplo, no ser el cuidador principal).

## 4. Seguridad: token de sesión con versión, y nada de listas negras

**Qué se eligió**: la sesión es un JWT firmado con HS256, con los claims mínimos (`sub`, `role`, `email`, `sv`), donde `sv` es la versión de sesión del usuario.

**Por qué**: subir la versión de sesión (`sessionVersion`) invalida todas las sesiones anteriores **sin** una tabla de tokens revocados. Es la misma idea con la que cerrar la sesión al cambiar la contraseña (HU-004) o al desvincular un dispositivo (HU-012). El bloqueo de login (HU-003) es persistido y cuenta con límite por IP adicional para no fabricar bloqueos de terceros. Y sin `JWT_SECRET` en producción el servidor no arranca (falla cerrado, no abre con un secreto por defecto).

## 5. Datos sensibles y Ley 1581 de 2012 (Colombia)

**Qué se eligió**: evidencia servidor-grabada de cada consentimiento, centrada en tres actos separados:

1. **La cuenta** (HU-001): con la aceptación de términos al registrarse, con fecha, versión del texto e IP.
2. **El titular en el canje** (HU-009): el adulto mayor acepta mientras escanea su QR; la evidencia queda junto al vínculo ("nunca un vínculo sin consentimiento ni un consentimiento sin vínculo").
3. **La ubicación** (HU-027): consentimiento independiente, granular y revocable, con retención de 30 días para los puntos de seguimiento y sin límite para el punto pegado a una alerta de emergencia.

**Por qué**: la ley exige que el consentimiento sea informado, específico y revocable; separar los tres actos es exactamente eso. La retención vive en una constante del dominio y una prueba lee el texto de los contratos para exigir que coincidan con la constante: el documento para humanos y el código no se desincronizan.

## 6. Tiempo real: un canal autenticado, con sala calculada al publicar

**Qué se eligió**: Socket.IO sobre el mismo servidor HTTP, con handshake que exige el JWT (misma firma y misma versión de sesión que el guard HTTP), sala por vínculos y audiencia calculada en el momento de publicar cada evento.

**Por qué**: la lección de un incidente (un canal sin auth que entregó alertas auidores existentes) se convirtió en regla dura del flujo de trabajo: "un canal sin autenticación no expone alertas de una persona a un usuario ajeno" (`docs/flujo-de-trabajo.md`). El canal es una optimización del aviso, nunca la autoridad: la ruta de lectura sigue siendo la fuente de verdad (HU-026). Y el uso del canal no está asociado a un "quién escucha ahora": la audiencia se recalcula al publicar, de modo que la desvinculación de un familiar lo excluye desde el evento siguiente.

## 7. Retiro suave y pasado inmutable

**Qué se eligió**: solo en actividades el borrado es lógico (`deletedAt`/`deletedBy` escritos por el dominio); la bitácora escribe `createdAt` una vez y ninguna lectura lo reescribe; el cumplimiento de una actividad solo se marca/deshace **hoy**.

**Por qué**: el pasado es historial del cuidado (y material clínico cuando lo lee un profesional): se consulta la HU-022, no se reescribe. El retiro suave permite depurar errores de dedo y deja evidencia de quién retiró. La frontera del "hoy" siempre se lee con la zona horaria guardada de la persona cuidada, no con la del que consulta.

## 8. Tiempo y zonas horarias: instante UTC + copia fotográfica de la zona

**Qué se eligió**: toda hora programada se guarda como instante universal (UTC) **más** la zona horaria del perfil al crear; la "hora de reloj" que el usuario programó se re-resuelve por día contra esa zona guardada.

**Por qué**: una pastilla "a las 8" es una hora de reloj, no un instante físico: si se guardara solo el instante, un cambio de horario de verano la correría. Si se recalculara contra la zona de hoy (no la de cuando se creó), un cambio de política de zona horaria también corrompería el programa. La copia fotográfica evita ambos. Cuando una hora programada cae en el hueco del cambio (una hora que ese día no existe), el sistema la salta con un aviso (`OCCURRENCE_SKIPPED`), nunca la inventa.

## 9. Flujo de trabajo: ODD con documentos por HU y commits revisables

**Qué se eligió**: cada HU vive como un documento de feature en `odd/tasks/` con tres secciones: `## Specs` (criterios del producto citados textualmente), `## Tasks` (las tareas) y `## Log` (el registro de decisiones y correcciones, sin resumir). El trabajo avanza por commits revisables de unas 400 líneas, con pruebas y documentación en cada unidad, y la revisión técnica por lentes (riesgo, confiabilidad, legibilidad, resiliencia) para las piezas de mayor riesgo (`docs/estado-del-proyecto.md`).

**Por qué**: el documento es la memoria del por qué. Cuando meses después alguien pregunta "¿por qué se decidió así?", la respuesta está en el `Log` de la HU, con la cita del criterio original, y no en la memoria de quien lo hizo. El método también define rama por tarea, `npm test` y `npm run typecheck` obligatorios antes de integrar a la rama principal, y promoción a producción con confirmación humana (`docs/flujo-de-trabajo.md`).

## 10. Notificaciones: puerto preparado para notificaciones móviles reales

**Qué se eligió**: los avisos (tiempo real y notificaciones móviles) salen por un puerto (`PushNotifierPort`) cuyo adaptador actual escribe en la consola del servidor.

**Por qué**: el caso de uso no cambia cuando entra la infraestructura real de notificaciones (Firebase Cloud Messaging), tal como la declara el anteproyecto en su marco tecnológico: solo se cambia el adaptador. Se decidió no fingir la entrega con un mock ambiental antes de que exista el proyecto de nube; el estado del proyecto lo lleva documentado (HU-026/HU-028) y la pieza que falta es operativa, no de diseño.

## 11. El anteproyecto y este dossier: qué hacer cuando difieren

El anteproyecto es el documento académico base del proyecto, y este dossier documenta el sistema tal como está construido. Para el trabajo del equipo, el código y sus pruebas son la fuente de verdad; para el documento final de grado y la sustentación, el anteproyecto es el marco prometido. Cuando ambos difieren, el dossier registra la divergencia con su sustento interno en la sección «Alineamiento con el anteproyecto» del `README.md`, con una tabla temática y las referencias internas que la sostienen, para que el documento final pueda narrar la decisión (qué se previó, qué se construyó y por qué cambió) en lugar de presentar dos documentos contradictorios.
