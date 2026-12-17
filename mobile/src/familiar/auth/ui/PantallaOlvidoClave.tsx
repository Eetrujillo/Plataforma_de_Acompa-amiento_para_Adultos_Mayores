import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import type { ReactElement } from 'react';
import type { EstadoOlvido } from './useOlvidoClave';
import { formatoRestante } from './useCuentaRegresiva';
import { aire } from '../../diseno';
import { colores, espaciado, radio, tipografia, toque } from '../../tema';

/**
 * Pantalla P4a · "olvidé mi contraseña" (RF-4.1). Presentacional. La
 * frase del éxito es la MISMA exista o no el correo — el 202 nunca distingue
 * (S4). RG-4: los cuatro estados pintan texto; RG-6: roles y etiquetas.
 */
export interface PropsPantallaOlvidoClave {
  estado: EstadoOlvido;
  restante: number | null;
  correo: string;
  alCambiarCorreo(valor: string): void;
  alPedirEnlace(): void;
  alVolverALogin(): void;
}

export function PantallaOlvidoClave({
  estado,
  restante,
  correo,
  alCambiarCorreo,
  alPedirEnlace,
  alVolverALogin,
}: PropsPantallaOlvidoClave): ReactElement | null {
  if (estado.tipo === 'enviado') {
    // S4: el éxito no distingue. RG-4: el estado vacía con texto accionable.
    return (
      <View style={estilos.pantalla}>
        <Text style={estilos.titulo} accessibilityRole="header" allowFontScaling>
          Revisá tu correo
        </Text>
        <Text style={estilos.texto} allowFontScaling>
          Si ese correo tiene una cuenta, le enviamos un enlace.
        </Text>
        <View style={estilos.controles}>
          <Pressable
            style={[estilos.boton, estilos.botonPrincipal]}
            accessibilityRole="button"
            accessibilityLabel="Volver al inicio de sesión"
            accessibilityHint="Regresa a la pantalla donde ingresas con tu clave nueva"
            onPress={alVolverALogin}
          >
            <Text style={estilos.textoPrincipal} allowFontScaling>
              Volver al inicio de sesión
            </Text>
          </Pressable>
        </View>
      </View>
    );
  }

  const esEnvio = estado.tipo === 'enviando';
  const conError = estado.tipo === 'error';
  const bloqueado = conError && estado.bloqueado;
  const faltaCorreo = correo.trim() === '';

  return (
    <View style={estilos.pantalla}>
      <Text style={estilos.titulo} accessibilityRole="header" allowFontScaling>
        Recuperar tu clave
      </Text>
      <Text style={estilos.texto} allowFontScaling>
        Escribí tu correo y te enviamos un enlace para crear una clave nueva.
      </Text>

      <Text style={estilos.etiqueta} allowFontScaling>
        Correo
      </Text>
      <TextInput
        style={estilos.campo}
        value={correo}
        onChangeText={alCambiarCorreo}
        accessibilityLabel="Correo"
        accessibilityHint="El correo con el que te registraste"
        accessibilityRole="text"
        autoComplete="email"
        inputMode="email"
        autoCapitalize="none"
      />

      {conError ? (
        <View style={estilos.tarjetaError}>
          <Text style={estilos.error} accessibilityRole="alert" allowFontScaling>
            {estado.mensaje}
          </Text>
          {bloqueado && restante !== null ? (
            <Text style={estilos.pista} allowFontScaling>
              {`Podés volver a intentar en ${formatoRestante(restante)}.`}
            </Text>
          ) : null}
        </View>
      ) : null}

      <View style={estilos.controles}>
        <Pressable
          style={[estilos.boton, estilos.botonPrincipal]}
          accessibilityRole="button"
          accessibilityLabel="Pedir el enlace"
          accessibilityHint="Envía el enlace de recuperación a ese correo"
          accessibilityState={{ disabled: faltaCorreo || bloqueado }}
          disabled={faltaCorreo || bloqueado}
          onPress={alPedirEnlace}
        >
          <Text style={estilos.textoPrincipal} allowFontScaling>
            {esEnvio ? 'Enviando...' : 'Pedir el enlace'}
          </Text>
        </Pressable>
        <Pressable
          style={[estilos.boton, estilos.botonSecundario]}
          accessibilityRole="button"
          accessibilityLabel="Volver al inicio de sesión"
          accessibilityHint="Regresa a la pantalla donde ingresas con tu clave"
          onPress={alVolverALogin}
        >
          <Text style={estilos.textoSecundario} allowFontScaling>
            Volver al inicio de sesión
          </Text>
        </Pressable>
      </View>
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
    marginBottom: espaciado.lg,
    textAlign: 'center',
  },
  texto: {
    fontSize: tipografia.cuerpo,
    color: colores.tinta,
    lineHeight: tipografia.cuerpo * tipografia.interlineado,
    textAlign: 'center',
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
    marginBottom: espaciado.lg,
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
  pista: {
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
