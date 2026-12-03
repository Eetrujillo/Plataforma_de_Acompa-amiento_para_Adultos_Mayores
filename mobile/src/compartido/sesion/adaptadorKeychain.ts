/**
 * Adaptador REAL del almacén de secretos: react-native-keychain, que en
 * Android respalda la entrada con el Keystore del sistema. El puerto
 * (`puertoSecretos.ts`) es la mitad testeable; esta fábrica es el único lugar
 * que importa el módulo nativo, y por eso ningún test la toca ni la importa.
 *
 * S1 (binario familiar): un adaptador, DOS pares de llaves. El servicio se
 * pasa por parámetro así cada binario tiene su propia bóveda —
 * `acompanamiento.sesion-senior` para el adulto mayor,
 * `acompanamiento.sesion-familiar` para el cuidador— y ningún JWT aparece
 * bajo las llaves del otro. Guardar el JWT del cuidador en MMKV a secas es
 * lo que RG-3 prohíbe.
 *
 * DEUDA DECLARADA, no escondida: el runner no puede leer el Keystore, así que
 * este adaptador no tiene pruebas. Su verificación real —guardar, leer,
 * borrar, dispositivo bloqueado— queda pendiente de una pasada en hardware
 * (no hay Android SDK ni dispositivo en esta máquina).
 */
import * as Llaves from 'react-native-keychain';
import type { AlmacenSecretos } from './puertoSecretos';

export const SERVICIO_SESION_SENIOR = 'acompanamiento.sesion-senior';
export const SERVICIO_SESION_FAMILIAR = 'acompanamiento.sesion-familiar';

function crearBoveda(servicio: string, dueño: string): AlmacenSecretos {
  return {
    async guardar(token: string): Promise<void> {
      const resultado = await Llaves.setGenericPassword(dueño, token, {
        service: servicio,
        accessible: Llaves.ACCESSIBLE.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
        securityLevel: Llaves.SECURITY_LEVEL.SECURE_HARDWARE,
      });
      if (resultado === false) {
        // Sin Keystore no hay sesión que guardar: mejor fallar alta que mentir
        // con un metadato que no se sostiene.
        throw new Error('el almacén de secretos rechazó el guardado del token');
      }
    },

    async leer(): Promise<string | null> {
      const credencial = await Llaves.getGenericPassword({ service: servicio });
      return credencial === false ? null : credencial.password;
    },

    async borrar(): Promise<boolean> {
      return Llaves.resetGenericPassword({ service: servicio });
    },
  };
}

/** Bóveda de la sesión del adulto mayor: su servicio, sus llaves (HU-018). */
export function crearBovedaKeychain(): AlmacenSecretos {
  return crearBoveda(SERVICIO_SESION_SENIOR, 'senior');
}

/**
 * S1: bóveda de la sesión del cuidador. Comparte la implementación de arriba
 * pero usa SU servicio: las llaves del token del familiar nunca tocan el
 * par `acompanamiento.sesion-senior` del adulto mayor.
 */
export function crearBovedaFamiliar(): AlmacenSecretos {
  return crearBoveda(SERVICIO_SESION_FAMILIAR, 'familiar');
}
