import { Linking, StyleSheet, Text, View } from 'react-native';
import { useMemo, useRef } from 'react';
import type { ReactElement } from 'react';

import {
  Camera,
  useCameraDevice,
  useCodeScanner,
  type Code,
} from 'react-native-vision-camera';

import type { Almacen } from '../../compartido/almacen/almacen';
import type { AlmacenSecretos } from '../../compartido/sesion/puertoSecretos';
import type { Canjeador, DatosSesionCanjeada } from './datos/canjeador';
import type { EstadoVinculo, PuertoCamaraVinculo } from './ui/useVinculo';
import { useVinculo } from './ui/useVinculo';
import { PantallaVinculo } from './ui/PantallaVinculo';
import { colores, tipografia } from '../tema';

/**
 * Adaptador REAL del escaneo de QR (T4): react-native-vision-camera **v4.7.3**,
 * la versión cuyo escáner existe en Android (`useCodeScanner`, activado por el
 * flag `VisionCamera_enableCodeScanner=true` de `android/gradle.properties`).
 * El API lo firma el paquete instalado (`src/hooks/useCodeScanner.ts`,
 * `src/types/CodeScanner.ts`, `src/types/CameraProps.ts`): el callback recibe
 * `Code[]`, y el valor crudo vive en `Code.value` con `type 'qr'`.
 *
 * ⚠️ Este archivo NO se unit-testea en el runner y es deliberado: importa el
 * módulo nativo de la cámara, que no existe ahí — igual que `adaptadorNotifee`
 * y `adaptadorKeychain`. Se mantiene delgado: no hay regla de negocio acá. La
 * validación del sobre, el consentimiento, el canje, el contador y los estados
 * viven en `ui/useVinculo` y `ui/PantallaVinculo`, que sí se prueban con
 * dobles. Sin Android SDK ni dispositivo en esta máquina, el escaneo real se
 * verifica en hardware: ver la deuda al pie de `odd/tasks/hu-009-vinculo-qr.md`.
 *
 * Las frases de acá también son pantalla (SN-5): ninguna id, ningún token, y
 * el mensaje de cámara ausente sale en tinta, no en el rojo del SOS (SN-9).
 */

/**
 * Puentes del montaje: los puertos que no son la cámara los trae la
 * composición (`navegador/composicion.ts`); este archivo sólo ata la cámara.
 */
export interface OpcionesMontajeVinculo {
  /** Canje de un solo uso (S3): la fábrica de `datos/canjeador.ts`, ya unida al HTTP. */
  canje: Canjeador;
  /** Almacén de secretos del Keystore (S5): por él entra el JWT canjeado. */
  secretos: AlmacenSecretos;
  /** Almacén del dispositivo: contador de fallos (S9) y metadato de sesión. */
  almacen: Almacen;
  /** El canje navega: al éxito, el navegador abre la rutina con la sesión (S5, S7). */
  alVincular(sesion: DatosSesionCanjeada): void;
  /**
   * P16a (RF-16.1): la frase EXACTA del aviso de desvinculación detectada.
   * Nula significa «sin revocación».
   */
  aviso?: string | null;
  /**
   * P16b (RF-16.2, SN-10): el botón SOS REAL del binario para la banda
   * reservada de la pantalla del vínculo.
   */
  botonSos?: ReactElement | null;
}

/**
 * P10 montada con la cámara viva (T5): une el puerto imperativo que pide
 * `useVinculo` con la cámara declarativa de VisionCamera. El puente es un ref:
 * `iniciarEscaneo` deja colgado el callback del gancho y el escáner nativo lo
 * llama con el crudo de cada código, que vive sólo en la llamada en vuelo
 * (S10): el valor entra a la validación del sobre y muere ahí.
 */
export function PantallaVinculoMontada({
  canje,
  secretos,
  almacen,
  alVincular,
  aviso = null,
  botonSos = null,
}: OpcionesMontajeVinculo): ReactElement | null {
  /** El callback del escaneo en vuelo: `null` significa cámara apagada. */
  const alRecebirCodigo = useRef<((codigo: string) => void) | null>(null);

  const camara = useMemo<PuertoCamaraVinculo>(() => ({
    // S7: el permiso se pide al ABRIR la pantalla, no al abrir la app.
    async pedir(): Promise<boolean> {
      const resultado = await Camera.requestCameraPermission();
      return resultado === 'granted';
    },
    abrirAjustes(): void {
      // Los ajustes se abren y ya: la promesa no se espera porque su fallo
      // no cambia el estado del vínculo ni dibuja nada.
      Linking.openSettings().catch(() => undefined);
    },
    iniciarEscaneo(onCodigo: (codigo: string) => void): void {
      alRecebirCodigo.current = onCodigo;
    },
    detenerEscaneo(): void {
      alRecebirCodigo.current = null;
    },
  }), []);

  const vinculo = useVinculo({
    camara,
    canjear: canje.canjear,
    secretos,
    almacen,
    alVincular,
  });

  /** El estado vigente es el último de la lista: así lo prueban los dobles (S7). */
  const estado = vinculo.estados[vinculo.estados.length - 1] as EstadoVinculo;

  return (
    <PantallaVinculo
      estado={estado}
      aviso={aviso}
      botonSos={botonSos}
      visor={
        estado.tipo === 'escaneando' ? (
          <VisorVisionCamera
            onCodigo={codigo => {
              // Después de `detenerEscaneo` pueden llegar códigos en vuelo:
              // el puente cerrado los suelta sin validar ni canjear nada.
              const alRecebir = alRecebirCodigo.current;
              if (alRecebir !== null) {
                alRecebir(codigo);
              }
            }}
          />
        ) : null
      }
      onAceptar={vinculo.aceptarConsentimiento}
      onRechazar={vinculo.rechazarConsentimiento}
      onReintentar={vinculo.reintentar}
      onAbrirAjustes={vinculo.abrirAjustes}
    />
  );
}

/**
 * La cámara viva: transliteración del ejemplo del paquete v4 — `useCameraDevice`
 * elige la trasera, `useCodeScanner{ codeTypes: ['qr'] }` arma el escáner y el
 * prop `codeScanner` del `Camera` activa ese pipeline y nada más (sin `photo`
 * ni `video`). Se desmonta al salir de `escaneando`: la cámara muere con la
 * pantalla y no queda corriendo detrás del consentimiento (S7).
 */
function VisorVisionCamera({ onCodigo }: { onCodigo: (codigo: string) => void }): ReactElement | null {
  const camaraTrasera = useCameraDevice('back');

  const escaner = useCodeScanner({
    codeTypes: ['qr'],
    onCodeScanned: (codigos: Code[]) => {
      // El crudo (S10) sale por la primera llamada decodificable y no se
      // retiene acá: quién lo valida es el gancho del vínculo (S1).
      for (const codigo of codigos) {
        if (typeof codigo.value === 'string' && codigo.value !== '') {
          onCodigo(codigo.value);
          return;
        }
      }
    },
  });

  if (camaraTrasera === undefined) {
    // S6: sin cámara no hay vínculo y no hay camino que pida escribir nada;
    // se dice qué pasa, sin id ni código, en tinta (SN-9).
    return (
      <View style={estilos.camaraVacia}>
        <Text style={estilos.textoCamaraVacia} allowFontScaling>
          Cámara no disponible.
        </Text>
      </View>
    );
  }

  return (
    <Camera device={camaraTrasera} isActive={true} codeScanner={escaner} style={estilos.camara} />
  );
}

const estilos = StyleSheet.create({
  camara: {
    flex: 1,
  },
  camaraVacia: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  textoCamaraVacia: {
    fontSize: tipografia.cuerpo,
    color: colores.tinta,
  },
});
