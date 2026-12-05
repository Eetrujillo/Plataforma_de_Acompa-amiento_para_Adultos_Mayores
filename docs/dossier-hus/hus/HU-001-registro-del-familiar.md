# HU-001 · Registro del familiar

## Resumen

El familiar crea su cuenta en la plataforma con su nombre, correo y contraseña. Es el punto de entrada del sistema: sin esta cuenta no existe ninguna otra acción.

## Quién la usa

El **familiar** (cuidador principal u otro miembro de la familia) que quiere empezar a usar la plataforma para acompañar a un adulto mayor.

## Qué problema resuelve y por qué se decidió

El proyecto necesitaba un punto de partida mínimo: el cliente web no podía compilarse hasta que existiera el primer módulo del servidor y su herramienta de base de datos, y esa pieza inicial se eligió ser el registro (`odd/tasks/hu-001-registro-familiar.md`). Se decidió construir primero el registro porque:

- valida la identidad de una persona real y trae consigo el **primer registro de consentimiento legal** (ver más abajo);
- define el patrón que copiarían todas las demás historias: caso de uso en el dominio, adaptadores externos, pruebas por criterio.

En un endurecimiento posterior (`odd/tasks/hu-001-advisory-hardening.md`) se reforzó cómo se captura la dirección de red (IP) como evidencia del consentimiento: el servidor solo confía en las direcciones reportadas por su propio proxy cuando la configuración lo declara, para que esa evidencia legal no se pueda falsificar desde fuera.

## Cómo está hecho

- **Módulo**: `auth` (autenticación), construido con arquitectura hexagonal (capa de dominio, capa de aplicación, capa de infraestructura).
- **Ruta**: `POST /api/auth/register` (ver `docs/auth-api.md`).
- **Dominio aislado**: la capa de dominio no importa Express, Mongoose ni bcrypt; recibe el repositorio de usuarios y la función de hash a través de puertos (interfaces) que el módulo de infraestructura satisface (`odd/tasks/hu-001-registro-familiar.md`).
- **Persistencia**: colección de usuarios en MongoDB (motor elegido a nivel de proyecto, ver `00-decisiones-transversales.md`).

## Decisiones de diseño y su justificación

| Decisión | Por qué |
| --- | --- |
| Contraseña guardada con bcrypt (factor de costo 10) | Es el equilibrio estándar entre seguridad y tiempo de respuesta para verificación de contraseñas. |
| Normalización del correo antes de validar duplicidad | Evita que `Pepe@Gmail.com` y `pepe@gmail.com` creen dos cuentas disfrazadas frente a un mismo buzón. La condición de carrera se traduce en el error `EMAIL_ALREADY_REGISTERED` (400) si dos registros compiten. |
| "Un error de validación no escribe nada" | Un intento de registro con datos inválidos no deja registros parciales en la base de datos. |
| Evidencia del consentimiento | Al crear la cuenta se guardan `acceptedTermsAt`, `termsVersion` e `ipAddress`: la prueba de que la persona aceptó el tratamiento de datos, necesaria frente a la Ley 1581 de 2012 de Colombia. |
## Con qué se conecta

- **La alimenta a todo el sistema**: la sesión (HU-003), los vínculos (HU-005) y toda ruta privada dependen de que exista la cuenta.
- **HU-002** toma el relevo: un registro recién creado no puede iniciar sesión hasta confirmar su correo.
