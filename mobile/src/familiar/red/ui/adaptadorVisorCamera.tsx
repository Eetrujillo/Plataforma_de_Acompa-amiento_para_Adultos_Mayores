import { StyleSheet, Text, View } from 'react-native';
import { useEffect, useState } from 'react';
import type { ReactElement } from 'react';

import {
  Camera,
  useCameraDevice,
  useCodeScanner,
  type Code,
} from 'react-native-vision-camera';

import type { VisorQrFamiliar } from './useCanjeQrFamiliar';
import { colores, tipografia } from '../../tema';

/**
 * Adaptador REAL del visor de canje (T5/S3): react-native-vision-camera
 * **v4.7.3**, la versión cuyo escáner existe en Android (`useCodeScanner`,
 * activado por el flag `VisionCamera_enableCodeScanner=true` de
 * `android/gradle.properties`). Implementa la interfaz `VisorQrFamiliar` que
 * consumen `useCanjeQrFamiliar` y `PantallaCanjeQrFamiliar`:
 * - `montar()` entrega la vista de cámara para montar en el marco del
 *   escaneo; la pantalla la monta SÓLO en `escaneando`, así que la cámara
 *   muere al salir del escaneo y no queda corriendo detrás del
 *   consentimiento.
 * - `iniciarEscaneo(alEscanear)` deja colgado el callback del gancho: el
 *   escáner nativo lo llama con el crudo de cada código, que vive sólo en la
 *   llamada en vuelo — entra a `validarSobreQrRed` y muere ahí, jamás al
 *   estado ni a un log (S3).
 *
 * ⚠️ Este archivo NO se unit-testea en el runner y es deliberado: importa el
 * módulo nativo de la cámara, que no existe ahí. Se mantiene delgado: acá no
 * hay regla de negocio — el sobre, el consentimiento y el canje viven en
 * `useCanjeQrFamiliar`, que sí se prueba con dobles. Sin dispositivo en esta
 * máquina, el escaneo real se verifica en hardware.
 */

/**
 * Fábrica del visor: crea la celda del callback en vuelo y devuelve el
 * objeto `VisorQrFamiliar` que el navegador (composición) inyecta al
 * gancho. La celda vive en el cierre: re-escanear con `iniciarEscaneo`
 * re-arma el callback sin re-montar la cámara.
 */
export function crearVisorCamera(): VisorQrFamiliar {
  let alRecebirCodigo: ((codigo: string) => void) | null = null;

  return {
    montar(): ReactElement {
      return <VisorVisionCamera leerCallback={() => alRecebirCodigo} />;
    },
    iniciarEscaneo(alEscanear: (codigo: string) => void): void {
      alRecebirCodigo = alEscanear;
    },
  };
}

/**
 * La cámara viva: `useCameraDevice` elige la trasera, `useCodeScanner
 * { codeTypes: ['qr'] }` arma el escáner y el prop `codeScanner` del
 * `Camera` activa ese pipeline y nada más (sin `photo` ni `video`). El
 * permiso se pide al MONTAR la vista (es decir, al entrar a `escaneando`).
 */
function VisorVisionCamera({
  leerCallback,
}: {
  /** El getter de la celda: cada lectura es el callback vigente, sin cierres viejos. */
  leerCallback(): ((codigo: string) => void) | null;
}): ReactElement | null {
  const camaraTrasera = useCameraDevice('back');
  const [permiso, setPermiso] = useState<'consultando' | 'concedido' | 'denegado'>('consultando');

  useEffect(() => {
    let vivo = true;
    Camera.requestCameraPermission().then(resultado => {
      if (vivo) {
        setPermiso(resultado === 'granted' ? 'concedido' : 'denegado');
      }
    });
    return () => {
      vivo = false;
    };
  }, []);

  const escaner = useCodeScanner({
    codeTypes: ['qr'],
    onCodeScanned: (codigos: Code[]) => {
      // El crudo sale por la primera llamada decodificable y no se retiene
      // acá: quién lo valida es el gancho del canje (`validarSobreQrRed`).
      const alRecebir = leerCallback();
      if (alRecebir === null) {
        return;
      }
      for (const codigo of codigos) {
        if (typeof codigo.value === 'string' && codigo.value !== '') {
          alRecebir(codigo.value);
          return;
        }
      }
    },
  });

  if (permiso === 'denegado' || camaraTrasera === undefined) {
    // Sin cámara no hay canje y no hay camino que pida tipear un token (S3):
    // se dice qué pasa, sin id ni código, en tinta.
    return (
      <View style={estilos.camaraVacia}>
        <Text style={estilos.textoCamaraVacia} allowFontScaling>
          Cámara no disponible.
        </Text>
      </View>
    );
  }

  if (permiso === 'consultando') {
    return <View style={estilos.camaraVacia} />;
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
