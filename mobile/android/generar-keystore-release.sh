#!/usr/bin/env bash
#
# Genera el keystore de FIRMA DE RELEASE y sus credenciales, los dos FUERA del
# repositorio, en ~/.android-keys/.
#
# Por qué fuera y por qué no se puede regenerar:
#   - Un keystore de release identifica al publicador ante Android. Si se pierde
#     o se filtra, la app no se puede volver a actualizar con el mismo
#     certificado: Play Store rechaza el cambio de firma y hay que publicar una
#     aplicación nueva con otro paquete.
#   - Por eso la contraseña se genera acá (aleatoria), se escribe sólo en el
#     archivo de propiedades y nunca se imprime en la salida de este script.
#
# Uso:
#   android/generar-keystore-release.sh
#
# Resultado:
#   ~/.android-keys/release.p12             el keystore (chmod 600)
#   ~/.android-keys/keystore.properties     storeFile/storePassword/keyAlias/keyPassword
#
# El build lee esa ruta por defecto. Para usar otra, exportá KEYSTORE_PROPERTIES.
#
# Respaldo obligatorio: copiá ~/.android-keys/ fuera de esta máquina (gestor de
# contraseñas o almacenamiento cifrado). Sin ese respaldo, la entrega queda
# atada a este disco.

set -euo pipefail

DESTINO="${HOME}/.android-keys"
KEYSTORE="${DESTINO}/release.p12"
PROPIEDADES="${DESTINO}/keystore.properties"
ALIAS="acompanamiento-release"

if [[ -e "${KEYSTORE}" || -e "${PROPIEDADES}" ]]; then
  echo "ERROR: ya existe ${KEYSTORE} o ${PROPIEDADES}." >&2
  echo "No se sobrescribe un keystore de release: si se reemplaza, los APK" >&2
  echo "firmados con el anterior dejan de poder actualizarse." >&2
  echo "Si de verdad querés empezar de cero, mové esos archivos a mano." >&2
  exit 1
fi

# El shim de mise para keytool falla sin versión fijada, así que se prefiere el
# binario del JDK cuando JAVA_HOME está definido.
if [[ -n "${JAVA_HOME:-}" && -x "${JAVA_HOME}/bin/keytool" ]]; then
  KEYTOOL="${JAVA_HOME}/bin/keytool"
elif command -v keytool >/dev/null 2>&1; then
  KEYTOOL="$(command -v keytool)"
else
  echo "ERROR: no se encontró keytool. Definí JAVA_HOME con el JDK instalado." >&2
  exit 1
fi

if ! command -v openssl >/dev/null 2>&1; then
  echo "ERROR: falta openssl para generar la contraseña." >&2
  exit 1
fi

# 32 caracteres alfanuméricos: sin '=' ni ':' para que el .properties no tenga
# que escapar nada, y sin '/' ni '+' que algunos formatos interpretan.
CLAVE="$(openssl rand -base64 48 | tr -dc 'A-Za-z0-9' | cut -c1-32)"
if [[ ${#CLAVE} -lt 32 ]]; then
  echo "ERROR: no se pudo generar la contraseña." >&2
  exit 1
fi

mkdir -p "${DESTINO}"
chmod 700 "${DESTINO}"

# La contraseña viaja por variable de entorno, nunca como argumento: `ps` y los
# registros de auditoría muestran la línea de comandos de cualquier proceso.
export CLAVE_FIRMA="${CLAVE}"

"${KEYTOOL}" -genkeypair -noprompt \
  -keystore "${KEYSTORE}" \
  -storetype PKCS12 \
  -alias "${ALIAS}" \
  -keyalg RSA -keysize 4096 -validity 10000 \
  -storepass:env CLAVE_FIRMA \
  -keypass:env CLAVE_FIRMA \
  -dname "CN=Acompanamiento Adultos Mayores, O=Plataforma de Acompanamiento, C=CO"

chmod 600 "${KEYSTORE}"

cat > "${PROPIEDADES}" <<EOF
# Credenciales de la firma de release. NUNCA se commitea: este archivo vive en
# ~/.android-keys/ y mobile/.gitignore excluye keystore.properties.
storeFile=${KEYSTORE}
storePassword=${CLAVE}
keyAlias=${ALIAS}
keyPassword=${CLAVE}
EOF
chmod 600 "${PROPIEDADES}"

echo "Keystore creado:"
echo "  ${KEYSTORE}"
echo "  ${PROPIEDADES}  (chmod 600)"
echo
echo "Huella SHA-256 del certificado (para anotar y comparar):"
"${KEYTOOL}" -list -v -keystore "${KEYSTORE}" -storepass:env CLAVE_FIRMA \
  | grep -i "SHA256:" | head -1
echo
echo "La contraseña quedó sólo en ${PROPIEDADES}; este script no la imprime."
echo "RESPALDÁ ~/.android-keys/ fuera de esta máquina: sin ese respaldo, la app"
echo "no se puede volver a actualizar con el mismo certificado."
