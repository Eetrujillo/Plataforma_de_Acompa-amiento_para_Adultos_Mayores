# Rediseño en las APK: barra inferior, aire y auditoría de ubicación

Implementación del rediseño aprobado en los artboards (`design/system.md`) dentro de la app
React Native `mobile/`, recompilación de los dos APK y auditoría del flujo de ubicación por GPS.

## Specs

- **S1.** «implemeta en las apk» — llevar a `mobile/src/{adulto,familiar}/` las reglas del sistema
  de diseño: barra de navegación inferior, márgenes de 24, relleno 18/20, alto de línea, filas
  homogéneas, un solo primario por pantalla y sólo los tokens del tema.
- **S2.** «quiero una navbar inferior en ambas apk que permita navegar entre sus funciones» — adulto
  mayor: Rutina · Auxilio · Bitácora · Ubicación; familiar: Inicio · Rutina · Bitácora · Familia.
- **S3.** «borra los archivos antiguos y genera los nuevos con los cambios aplicados» — los dos APK
  release se regeneran tras implementar; el build viejo no se conserva.
- **S4.** «esta funcionando? si no como se hace? podemos usar el gps integrado del telefono? que
  opciones tenemos?» — auditoría del flujo de ubicación de punta a punta (permiso, captura, envío,
  lectura y mapa) y opciones para usar el GPS del teléfono.
- **S5.** La regla de la app del adulto mayor no se negocia: texto ≥20, área ≥48×48, contraste AA,
  cero credenciales, SOS siempre visible, nunca ícono solo.

## Tasks

| ID | Specs | Ruta | Estado |
| --- | --- | --- | --- |
| T1 | S1, S2, S5 | worker — app del adulto mayor (`mobile/src/adulto/**`) | — |
| T2 | S1, S2, S5 | worker — app del familiar (`mobile/src/familiar/**`) | — |
| T3 | S3 | inline — borrar APK viejos y compilar los dos release | — |
| T4 | S4 | explore — auditoría del flujo de ubicación y GPS | — |

## Log

- **L1.** (pedido original, literal) «implemeta en las apk, borra los archivos antiguos y genera los
  nuevos con los cambios aplicados, luego comprueba algo, creo que tengo un apartado para verificar
  la ubicacion de GPS desde la apk del familiar que situa al adulto en el mapa, esta funcionando? si
  no como se hace? podemos usar el gps integrado del telefono? que opciones tenemos?»
- **L2.** (evidencia) dependencias: `@react-navigation/native` 7 + `native-stack`, sin
  `bottom-tabs`; `@react-native-community/geolocation` 3.4 y `react-native-maps` 1.29 presentes.
  Sin librería de íconos: los controles son botones con texto.
- **L3.** (evidencia) el adulto navega con `PilaTablero` (stack) de 4 pantallas: Rutina, Ficha,
  Bitacora, Ubicacion; el familiar lo hace con estados dentro de `FlujoPanelFamiliar`.
- **L4.** (evidencia) APK actuales: `mobile/android/app/build/outputs/apk/{adulto,familiar}/release/`
  del 16-dic-2026.

- **L5.** (evidencia) T1 implementado: `mobile/src/adulto/navegador/BarraInferior.tsx` (nuevo, 4 destinos
  de texto, 84 de alto, 20 px de etiqueta, `accessibilityState.selected`) montado en las cuatro pantallas
  de `PilaTablero` debajo de la banda del SOS. Márgenes 24, relleno 18/20, aviso 14/18, alto de línea 1.5,
  un solo primario por pantalla. 8 archivos, +186/−67.
- **L6.** (evidencia) T2 implementado: `mobile/src/familiar/navegador/BarraInferior.tsx` (4 destinos:
  Inicio, Rutina, Bitácora, Familia) en el contenedor de las 12 vistas de sesión de
  `FlujoPanelFamiliar`; `mobile/src/familiar/diseno.ts` con las medidas del sistema. Sin barra en las
  vistas de autenticación. 24 archivos, +423/−99.
- **L7.** (verificación propia) `npx tsc --noEmit` → exit 0; `npx jest` completo → **120 suites, 1395
  tests en verde** (antes 118/1378: las suites nuevas de la barra suman 2 y 17).
- **L8.** (evidencia) T4 auditoría de ubicación: permiso y medición ✅, consentimiento ✅, envío cada 30
  min ✅ con la app abierta, ❌ con la app cerrada (temporizador en React), SOS con ubicación opcional ✅,
  backend guarda y retiene 30 días (purga por script con cron) ✅, familiar lee y pinta mapa ⚠️
  (refresco sólo manual y `MAPS_API_KEY` vacía en `gradle.properties` → el mapa no inicializa).
- **L9.** (decisión del humano) autorizado el `git push` a `origin/dev-kevin` al cerrar (rama de pruebas).
- **L10.** (incidente) la primera compilación falló: `JAVA_HOME` apunta a `Android Studio/jbr`, que no
  existe; el JDK instalado está en `C:/Program Files/Eclipse Adoptium/jdk-17.0.21.10002-hotspot`. Se
  sobrescribe la variable sólo para la invocación de Gradle.
