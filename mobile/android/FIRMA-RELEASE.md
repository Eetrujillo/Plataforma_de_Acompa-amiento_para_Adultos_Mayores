# Firma de release de los APK

Los dos binarios (`adulto` y `familiar`) se firman con un **keystore propio del
proyecto**, que vive **fuera del repositorio**. El keystore de debug que trae el
andamiaje sólo sirve para desarrollo.

## Por qué no se firma release con debug

Android identifica al publicador por el certificado de firma. Si un APK de
release sale con el certificado de debug:

- cualquiera puede firmar un APK que Android acepta como actualización del
  nuestro (el `debug.keystore` está en el repo, con la contraseña pública);
- cuando llegue el keystore real, **no se puede actualizar** la app instalada:
  Android rechaza el cambio de certificado y obliga a desinstalar y perder los
  datos del usuario.

Por eso `assembleRelease` **falla** si falta el archivo de credenciales, en vez
de caer al keystore de debug en silencio.

## Generarlo (una sola vez en la vida del proyecto)

```sh
android/generar-keystore-release.sh
```

Crea, con permisos `600` y `700` en el directorio:

| Ruta | Qué es |
| --- | --- |
| `~/.android-keys/release.p12` | el keystore (PKCS12, RSA 4096, 10.000 días) |
| `~/.android-keys/keystore.properties` | `storeFile`, `storePassword`, `keyAlias`, `keyPassword` |

La contraseña se genera aleatoria dentro del script y **nunca se imprime**: queda
sólo en `keystore.properties`. El script se niega a sobrescribir un keystore
existente.

Si el equipo prefiere otra ubicación, exportá `KEYSTORE_PROPERTIES` con la ruta
del `.properties` antes de compilar; el build lo respeta.

## Compilar

```sh
cd android
./gradlew :app:assembleAdultoRelease  -Pbinario=adulto
./gradlew :app:assembleFamiliarRelease -Pbinario=familiar
```

Los APK quedan en `app/build/outputs/apk/<flavor>/release/`.

## Verificar la firma antes de entregar

```sh
$ANDROID_HOME/build-tools/<versión>/apksigner verify --print-certs \
  app/build/outputs/apk/adulto/release/app-adulto-release.apk
```

Debe imprimir `CN=Acompanamiento Adultos Mayores` y la huella SHA-256 anotada al
generar el keystore. Si dice `CN=Android Debug`, el binario **no** se entrega.

## Respaldo: obligatorio, y fuera de esta máquina

Si se pierde `release.p12` o su contraseña, la aplicación **no se puede volver a
actualizar** con el mismo certificado: hay que publicar una app nueva con otro
`applicationId`. Guardá una copia cifrada (gestor de contraseñas o
almacenamiento cifrado) y la contraseña por separado. El keystore no se commitea
ni se comparte por chat.

## Ver también

- `mobile/.gitignore`: excluye `keystore.properties`, `*.p12` y `*.jks`.
- `android/app/build.gradle`: `signingConfigs` lee el `.properties`; el bloque
  final añade la puerta que falla sin él.
