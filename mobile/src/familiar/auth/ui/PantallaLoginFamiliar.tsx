import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import type { ReactElement } from 'react';
import type { EstadoLogin } from './useLoginFamiliar';
import { formatoRestante } from './useCuentaRegresiva';
import { aire } from '../../diseno';
import { colores, espaciado, radio, tipografia, toque } from '../../tema';

/**
 * Pantalla P1 · login del cuidador (HU-003). Presentacional: no elige
 * transportes ni almacenes. El 401 es UNA frase genérica sin pista de campo
 * (S10); los dos 429 pintan SU mensaje y SU reloj (S11); la 403 ofrece una
 * sola salida: ir a verificar el correo sin iniciar sesión (S12). El botón
 * queda deshabilitado sólo si faltan campos (RFN-1.3) y la clave se escribe
 * a ciegas (RFN-1.1).
 */
export interface PropsPantallaLogin {
  estado: EstadoLogin;
  restante: number | null;
  correo: string;
  clave: string;
  alCambiarCorreo(valor: string): void;
  alCambiarClave(valor: string): void;
  alEntrar(): void;
  alIrACrearCuenta(): void;
  /** S12: única salida de la 403_EMAIL_NOT_VERIFIED. */
  alIrAVerificarCorreo(): void;
  /** P4: la salida a la recuperación de la clave. */
  alOlvidarClave(): void;
}

export function PantallaLoginFamiliar({
  estado,
  restante,
  correo,
  clave,
  alCambiarCorreo,
  alCambiarClave,
  alEntrar,
  alIrACrearCuenta,
  alIrAVerificarCorreo,
  alOlvidarClave,
}: PropsPantallaLogin): ReactElement | null {
  if (estado.tipo === 'exito') {
    // El éxito no dibuja: el navegador lleva al panel (RG-4).
    return null;
  }

  const faltaCampos = correo.trim() === '' || clave === '';
  const conError = estado.tipo === 'error';
  /** C4: con el bloqueo vigente, `Entrar` no ofrece un golpe que no funciona. */
  const bloqueado = conError && estado.bloqueado;

  return (
    <View style={estilos.pantalla}>
      <Text
        style={estilos.titulo}
        accessibilityRole="header"
        allowFontScaling
      >
        Entra a tu cuenta
      </Text>

      <TextoCampo etiqueta="Correo" ayuda="El correo con el que te registraste">
        <TextInput
          style={estilos.campo}
          value={correo}
          onChangeText={alCambiarCorreo}
          accessibilityLabel="Correo"
          accessibilityHint="El correo con el que te registraste"
          autoComplete="email"
          inputMode="email"
          autoCapitalize="none"
        />
      </TextoCampo>

      <TextoCampo etiqueta="Clave" ayuda="Tu contraseña">
        <TextInput
          style={estilos.campo}
          value={clave}
          onChangeText={alCambiarClave}
          accessibilityLabel="Clave"
          accessibilityHint="Tu contraseña"
          secureTextEntry
          autoComplete="password"
          autoCapitalize="none"
        />
      </TextoCampo>

      {conError ? (
        <View style={estilos.tarjetaError}>
          <Text style={estilos.error} accessibilityRole="alert" allowFontScaling>
            {estado.mensaje}
          </Text>
          {/* S11: el reloj del bloqueo va con SU mensaje, no con otro. */}
          {estado.bloqueado && restante !== null ? (
            <Text style={estilos.cuentaBloqueo} allowFontScaling>
              {`Podés volver a intentar en ${formatoRestante(restante)}.`}
            </Text>
          ) : null}
          {/* S12: la única salida extra es ir a verificación del correo. */}
          {estado.salida === 'verificar' ? (
            <Pressable
              style={[estilos.boton, estilos.botonSecundario]}
              accessibilityRole="button"
              accessibilityLabel="Verificar el correo"
              accessibilityHint="Va a la pantalla donde pides el enlace de verificación"
              onPress={alIrAVerificarCorreo}
            >
              <Text style={estilos.textoSecundario} allowFontScaling>
                Verificar el correo
              </Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}

      {/* C3: mientras la sesión se persiste hay texto — nunca pantalla en blanco. */}
      {estado.tipo === 'guardando' ? (
        <Text style={estilos.cuentaBloqueo} accessibilityRole="text" allowFontScaling>
          Guardando tu sesión...
        </Text>
      ) : null}

      <View style={estilos.controles}>
        <Pressable
          style={[estilos.boton, estilos.botonPrincipal]}
          accessibilityRole="button"
          accessibilityLabel="Entrar"
          accessibilityHint="Ingresa a tu cuenta con estos datos"
          accessibilityState={{ disabled: faltaCampos || bloqueado }}
          disabled={faltaCampos || bloqueado}
          onPress={alEntrar}
        >
          <Text
            style={estilos.textoPrincipal}
            allowFontScaling
          >
            {estado.tipo === 'enviando' ? 'Entrando...' : 'Entrar'}
          </Text>
        </Pressable>
        {/* En un estado de error, la salida es única: no se ofrece crear cuenta. */}
        {!conError ? (
          <Pressable
            style={[estilos.boton, estilos.botonSecundario]}
            accessibilityRole="button"
            accessibilityLabel="Crear cuenta"
            accessibilityHint="Va al registro de un nuevo cuidador"
            onPress={alIrACrearCuenta}
          >
            <Text style={estilos.textoSecundario} allowFontScaling>
              Crear cuenta
            </Text>
          </Pressable>
        ) : null}
        <Pressable
          style={[estilos.boton, estilos.botonSecundario]}
          accessibilityRole="button"
          accessibilityLabel="Olvidé la clave"
          accessibilityHint="Va a la pantalla donde pides el enlace de recuperación"
          onPress={alOlvidarClave}
        >
          <Text style={estilos.textoSecundario} allowFontScaling>
            Olvidé la clave
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

function TextoCampo({
  etiqueta,
  ayuda,
  children,
}: {
  etiqueta: string;
  ayuda: string;
  children: ReactElement;
}): ReactElement {
  return (
    <View style={estilos.grupoCampo}>
      <Text style={estilos.etiqueta} allowFontScaling>
        {etiqueta}
      </Text>
      {children}
      {/* La pista del campo vive en la propia entrada (RG-6). */}
      <Text style={estilos.pistaOk} accessibilityRole="text" allowFontScaling>
        {ayuda}
      </Text>
    </View>
  );
}

const estilos = StyleSheet.create({
  pantalla: {
    flex: 1,
    backgroundColor: colores.fondo,
    justifyContent: 'center',
    paddingHorizontal: aire.margenLateral,
    paddingVertical: aire.aireVertical,
  },
  titulo: {
    fontSize: tipografia.titulo,
    color: colores.tinta,
    lineHeight: tipografia.titulo * tipografia.interlineado,
    marginBottom: espaciado.xl,
    textAlign: 'center',
  },
  grupoCampo: {
    marginBottom: espaciado.lg,
  },
  etiqueta: {
    fontSize: tipografia.cuerpoSecundario,
    color: colores.tintaSecundaria,
    marginBottom: espaciado.xs,
  },
  campo: {
    minHeight: toque.minimo,
    fontSize: tipografia.cuerpo,
    color: colores.tinta,
    borderWidth: 1,
    borderColor: colores.linea,
    borderRadius: radio.chico,
    backgroundColor: colores.superficie,
    paddingHorizontal: espaciado.md,
  },
  pistaOk: {
    fontSize: tipografia.cuerpoSecundario,
    color: colores.tintaSecundaria,
    marginTop: espaciado.xs,
  },
  tarjetaError: {
    backgroundColor: colores.superficie,
    borderColor: colores.linea,
    borderWidth: 1,
    borderRadius: radio.grande,
    padding: espaciado.lg,
    marginBottom: espaciado.lg,
  },
  error: {
    fontSize: tipografia.cuerpo,
    color: colores.aviso,
    lineHeight: tipografia.cuerpo * tipografia.interlineado,
  },
  cuentaBloqueo: {
    fontSize: tipografia.cuerpoSecundario,
    color: colores.tintaSecundaria,
    marginTop: espaciado.xs,
  },
  controles: {
    gap: toque.separacion,
  },
  boton: {
    minHeight: toque.minimo,
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: radio.chico,
    paddingVertical: espaciado.md,
  },
  botonPrincipal: {
    backgroundColor: colores.tinta,
  },
  textoPrincipal: {
    fontSize: tipografia.cuerpo,
    color: colores.fondo,
    lineHeight: tipografia.cuerpo * tipografia.interlineado,
  },
  botonSecundario: {
    backgroundColor: colores.superficie,
    borderWidth: 1,
    borderColor: colores.tintaSecundaria,
  },
  textoSecundario: {
    fontSize: tipografia.cuerpo,
    color: colores.tinta,
    lineHeight: tipografia.cuerpo * tipografia.interlineado,
  },
});
