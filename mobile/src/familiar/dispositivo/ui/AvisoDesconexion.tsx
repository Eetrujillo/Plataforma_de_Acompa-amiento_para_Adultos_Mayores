import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { ReactElement } from 'react';
import type { EstadoCanal } from '../../../compartido/realtime/puertoRealtime';
import type { PerfilSenior } from '../../perfiles/datos/puertoPerfiles';
import { aire } from '../../diseno';
import { colores, espaciado, radio, tipografia, toque } from '../../tema';
import { instanteDeLaDesconexion, perfilDelAviso } from './descripcionDeAviso';
import type { AvisoDePerfil } from './useAvisoDesconexion';

/**
 * La banda del aviso de desconexión sobre el panel del familiar (P24 · T1,
 * HU-028). PRESENTACIONAL: los avisos los lleva el gancho
 * (`useAvisoDesconexion`) y el nombre y la zona salen de la lista que el
 * panel ya tiene — nunca del evento, que sólo trae el `seniorId` (S1).
 *
 * Lo que se clava acá es del contrato y de las reglas globales: el texto
 * dice qué hacer y nunca qué falló, sin ids ni códigos (RG-1, RG-2); la
 * hora del servidor se resuelve en la zona del PERFIL (RG-5); la banda no
 * borra ni ensucia el panel — la lista sigue ahí y sigue siendo usable
 * (S3) —; el canal caído se DICE y no se disfraza de fallo del panel (S4);
 * el descarte es un botón etiquetado con rol, etiqueta y pista, nunca un
 * gesto escondido (RG-6).
 */
export interface PropsAvisoDesconexion {
  /** Los avisos vivos que el gancho todavía no dejó descartar. */
  avisos: AvisoDePerfil[];
  /** La lista del panel: el nombre y la zona salen de ACÁ. */
  perfiles: PerfilSenior[];
  /** S4: la pieza separada del canal — su caída no es un error del panel. */
  estadoCanal: EstadoCanal;
  /** S3: el descarte lo aplica el gancho; acá sólo se avisa con ESE perfil. */
  alDescartar(seniorId: string): void;
}

export function AvisoDesconexion({
  avisos,
  perfiles,
  estadoCanal,
  alDescartar,
}: PropsAvisoDesconexion): ReactElement | null {
  // Con el canal vivo y sin avisos no hay nada que decir en el panel.
  if (avisos.length === 0 && estadoCanal === 'conectado') {
    return null;
  }

  return (
    <View style={estilos.banda}>
      {estadoCanal === 'conectado' ? null : (
        <Text style={estilos.canal} allowFontScaling accessibilityRole="text">
          {estadoCanal === 'sinCanal'
            ? 'Sin conexión en tiempo real. La pantalla sigue consultando al servidor.'
            : 'Conexión en tiempo real: reconectando…'}
        </Text>
      )}

      {avisos.map(aviso => {
        const perfil = perfilDelAviso(aviso.seniorId, perfiles);
        return (
          <View key={aviso.seniorId} style={estilos.tarjeta}>
            <Text
              style={estilos.titulo}
              accessibilityRole="header"
              allowFontScaling
              accessibilityLabel={`Aviso de ${perfil.nombre}`}
              accessibilityHint="El teléfono de este adulto mayor lleva en silencio"
            >
              {`Aviso de ${perfil.nombre}`}
            </Text>
            {perfil.conocido ? null : (
              <Text style={estilos.texto} allowFontScaling>
                Un adulto mayor que acompañás no figura en la lista.
              </Text>
            )}
            <Text style={estilos.hora} allowFontScaling>
              {`Última actividad: ${instanteDeLaDesconexion(aviso.lastSeenAt, perfil.zona)}`}
            </Text>
            <Text style={estilos.texto} allowFontScaling>
              {perfil.conocido ? 'Entrá a ver cómo está.' : 'Actualizá la lista de perfiles.'}
            </Text>
            <Pressable
              style={estilos.boton}
              accessibilityRole="button"
              accessibilityLabel={`Descartar el aviso de ${perfil.nombre}`}
              accessibilityHint="Quita este aviso del panel; si el teléfono vuelve a quedar en silencio, el aviso reaparece"
              onPress={() => alDescartar(aviso.seniorId)}
            >
              <Text style={estilos.textoBoton} allowFontScaling>
                Descartar
              </Text>
            </Pressable>
          </View>
        );
      })}
    </View>
  );
}

const estilos = StyleSheet.create({
  banda: {
    gap: espaciado.sm,
    marginBottom: espaciado.md,
  },
  canal: {
    fontSize: tipografia.cuerpoSecundario,
    lineHeight: tipografia.cuerpoSecundario * tipografia.interlineado,
    color: colores.tintaSecundaria,
  },
  tarjeta: {
    backgroundColor: colores.avisoFondo,
    borderColor: colores.aviso,
    borderWidth: 1,
    borderRadius: radio.chico,
    paddingVertical: aire.rellenoAvisoVertical,
    paddingHorizontal: aire.rellenoAvisoHorizontal,
    gap: espaciado.sm,
  },
  titulo: {
    fontSize: tipografia.cuerpo,
    lineHeight: tipografia.cuerpo * tipografia.interlineado,
    color: colores.tinta,
    fontWeight: '700',
  },
  texto: {
    fontSize: tipografia.cuerpoSecundario,
    lineHeight: tipografia.cuerpoSecundario * tipografia.interlineado,
    color: colores.tinta,
  },
  hora: {
    fontSize: tipografia.cuerpoSecundario,
    lineHeight: tipografia.cuerpoSecundario * tipografia.interlineado,
    color: colores.tintaSecundaria,
  },
  boton: {
    minHeight: toque.minimo,
    minWidth: toque.minimo,
    alignSelf: 'flex-start',
    borderRadius: radio.chico,
    backgroundColor: colores.superficie,
    borderWidth: 1,
    borderColor: colores.linea,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: espaciado.lg,
  },
  textoBoton: {
    fontSize: tipografia.cuerpoSecundario,
    color: colores.tinta,
  },
});
