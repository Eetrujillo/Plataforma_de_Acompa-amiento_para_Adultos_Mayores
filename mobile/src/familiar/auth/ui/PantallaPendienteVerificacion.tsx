import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { ReactElement } from 'react';
import type { EstadoPendiente } from './usePendienteVerificacion';
import { formatoRestante } from './useCuentaRegresiva';
import { aire } from '../../diseno';
import { colores, espaciado, radio, tipografia, toque } from '../../tema';

/**
 * Pantalla P3 · «Revisá tu correo» (HU-002). Presentacional. S7: muestra el
 * estado pendiente tras el registro y, si llega la confirmación, ofrece ir
 * al login sin iniciar sesión. S8: el 429 del reenvío muestra SU texto,
 * deshabilita el botón y camina SU cuenta regresiva. S9: el canje del
 * enlace 🔴 queda bloqueado por R4 — no hay deep link aún, así que esta
 * pantalla no pide ni acepta pegar un token: el canje vive como máquina del
 * gancho y ninguna vista lo consume todavía.
 */
export interface PropsPendiente {
  estado: EstadoPendiente;
  correo: string;
  restante: number | null;
  alPedirOtroEnlace(): void;
  alEntrar(): void;
  /** C8: la salida de la pantalla sin matar la app («Ya tengo cuenta»). */
  alYaTengoCuenta(): void;
}

export function PantallaPendienteVerificacion({
  estado,
  correo,
  restante,
  alPedirOtroEnlace,
  alEntrar,
  alYaTengoCuenta,
}: PropsPendiente): ReactElement {
  return (
    <View style={estilos.pantalla}>
      <Text style={estilos.titulo} accessibilityRole="header" allowFontScaling>
        Revisá tu correo
      </Text>

      {estado.tipo === 'pendiente' ? (
        <TextoCuerpo>{estado.enviado ? 'Te enviamos el enlace de verificación.' : 'El enlace todavía no salió.'}</TextoCuerpo>
      ) : null}
      {estado.tipo === 'pendiente' ? (
        // C10: el estado vacío declarado: sin correo no se muestra una línea
        // rota («Lo mandamos a »); se dice qué falta.
        <TextoCuerpo>
          {correo.trim() === ''
            ? 'No sabemos a qué correo llegó el enlace.'
            : `Lo mandamos a ${correo}.`}
        </TextoCuerpo>
      ) : null}
      {estado.tipo === 'reenviando' ? (
        // RG-4: la espera con texto, no spinner desnudo.
        <TextoCuerpo>Pidiendo el enlace...</TextoCuerpo>
      ) : null}
      {estado.tipo === 'confirmado' ? (
        <TextoCuerpo>Tu correo quedó verificado.</TextoCuerpo>
      ) : null}
      {estado.tipo === 'error' ? (
        <View style={estilos.tarjetaError}>
          {/* RG-2: la frase es la del sobre; vencido y usado se ven igual. */}
          <Text style={estilos.alerta} accessibilityRole="alert" allowFontScaling>
            {estado.mensaje}
          </Text>
          {estado.bloqueado && restante !== null ? (
            <Text style={estilos.cuentaBloqueo} allowFontScaling>
              {`Podés pedir otro enlace en ${formatoRestante(restante)}.`}
            </Text>
          ) : null}
        </View>
      ) : null}

      <View style={estilos.controles}>
        {estado.tipo === 'confirmado' ? (
          <Pressable
            style={[estilos.boton, estilos.botonPrincipal]}
            accessibilityRole="button"
            accessibilityLabel="Ir a entrar"
            accessibilityHint="Lleva al login para que entres con tu cuenta confirmada"
            onPress={alEntrar}
          >
            <Text style={estilos.textoPrincipal} allowFontScaling>
              Ir a entrar
            </Text>
          </Pressable>
        ) : (
          <Pressable
            style={[estilos.boton, estilos.botonPrincipal]}
            accessibilityRole="button"
            accessibilityLabel="Pedir otro enlace"
            accessibilityHint="Reenvía el correo de verificación a tu correo"
            accessibilityState={{ disabled: estado.tipo === 'reenviando' || restante !== null }}
            disabled={estado.tipo === 'reenviando' || restante !== null}
            onPress={alPedirOtroEnlace}
          >
            <Text style={estilos.textoPrincipal} allowFontScaling>
              Pedir otro enlace
            </Text>
          </Pressable>
        )}
        {/* C8: la salida de la pantalla sin matar la app. */}
        {estado.tipo !== 'confirmado' ? (
          <Pressable
            style={[estilos.boton, estilos.botonSecundario]}
            accessibilityRole="button"
            accessibilityLabel="Ya tengo cuenta"
            accessibilityHint="Va al login para entrar con tu cuenta"
            onPress={alYaTengoCuenta}
          >
            <Text style={estilos.textoSecundario} allowFontScaling>
              Ya tengo cuenta
            </Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

function TextoCuerpo({ children }: { children: string }): ReactElement {
  return (
    <Text style={estilos.cuerpo} allowFontScaling>
      {children}
    </Text>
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
  cuerpo: {
    fontSize: tipografia.cuerpo,
    color: colores.tinta,
    textAlign: 'center',
    lineHeight: tipografia.cuerpo * tipografia.interlineado,
    marginBottom: espaciado.md,
  },
  tarjetaError: {
    backgroundColor: colores.superficie,
    borderColor: colores.linea,
    borderWidth: 1,
    borderRadius: radio.grande,
    paddingVertical: aire.rellenoAvisoVertical,
    paddingHorizontal: aire.rellenoAvisoHorizontal,
    marginBottom: espaciado.lg,
  },
  alerta: {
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
