/**
 * Adaptador REAL del almacén de secretos (S5): react-native-keychain, que en
 * Android respalda la entrada con el Keystore del sistema. El puerto
 * (`puertoSecretos.ts`) es la mitad testeable; esta fábrica es el único lugar
 * que importa el módulo nativo, y por eso ningún test la toca ni la importa.
 *
 * DEUDA DECLARADA, no escondida: el runner no puede leer el Keystore, así que
 * este adaptador no tiene pruebas. Su verificación real —guardar, leer,
 * borrar, dispositivo bloqueado— queda pendiente de una pasada en hardware
 * (no hay Android SDK ni dispositivo en esta máquina).
 */
import * as Llaves from 'react-native-keychain';
import type { AlmacenSecretos } from './puertoSecretos';

export const SERVICIO_SESION_SENIOR = 'acompanamiento.sesion-senior';

export function crearBovedaKeychain(): AlmacenSecretos {
  return {
    async guardar(token: string): Promise<void> {
      const resultado = await Llaves.setGenericPassword('senior', token, {
        service: SERVICIO_SESION_SENIOR,
        accessible: Llaves.ACCESSIBLE.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
        securityLevel: Llaves.SECURITY_LEVEL.SECURE_HARDWARE,
      });
      if (resultado === false) {
        // Sin Keystore no hay sesión que guardar: mejor fallar alta que menter
        // con un metadato que no se sostiene.
        throw new Error('el almacén de secretos rechazó la guardado del token');
      }
    },

    async leer(): Promise<string | null> {
      const credencial = await Llaves.getGenericPassword({
        service: SERVICIO_SESION_SENIOR,
      });
      return credencial === false ? null : credencial.password;
    },

    async borrar(): Promise<boolean> {
      return Llaves.resetGenericPassword({ service: SERVICIO_SESION_SENIOR });
    },
  };
}
