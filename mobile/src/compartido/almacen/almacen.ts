/**
 * Almacén de la app. RG-3: los tokens viven SOLO acá, cifrados, y nunca en un
 * log, en consola ni en la memoria de un reporte.
 *
 * El puerto es la mitad testeable: el runner no tiene el módulo nativo. El
 * adaptador real (MMKV cifrado) se pide por fábrica para que ningún test lo
 * importe sin querer.
 */
export interface Almacen {
  leer(clave: string): string | null;
  escribir(clave: string, valor: string): void;
  borrar(clave: string): void;
}

/** Doble en memoria: se inyecta en tests y en el arranque sin módulo nativo. */
export function crearAlmacenEnMemoria(inicial: Record<string, string> = {}): Almacen {
  const datos = new Map(Object.entries(inicial));

  return {
    leer: clave => datos.get(clave) ?? null,
    escribir: (clave, valor) => {
      datos.set(clave, valor);
    },
    borrar: clave => {
      datos.delete(clave);
    },
  };
}

/** Claves del almacén, en un solo lugar para que no se escriban a mano. */
export const CLAVES = {
  sesionSenior: 'sesion.senior.v1',
  /**
   * S1 (binario familiar): metadato de la sesión del cuidador. Llave PROPIA,
   * separada de `sesionSenior`: dos binarios, dos sesiones. El token del
   * cuidador NUNCA vive acá — va a la bóveda de
   * `acompanamiento.sesion-familiar` (compartido/sesion/adaptadorKeychain.ts).
   */
  sesionFamiliar: 'sesion.familiar.v1',
  rutinaDelDia: 'rutina.dia.v1',
  cumplidasLocales: 'rutina.cumplidas.v1',
  /**
   * S1 (HU-029): confirmaciones offline pendientes — cada una con el instante
   * del toque capturado UNA vez (S3). Entra ANTES de intentar la red y sólo
   * la respuesta del contrato la retira; ni un sin conexión, ni una ventana
   * vencida la descartan (la política del reenvío la juzga, no la borra).
   */
  confirmacionesPendientes: 'rutina.confirmaciones.v1',
  /** S9 (HU-009): contador local de fallos del canje, por dispositivo. */
  vinculoFallos: 'vinculo.fallos.v1',
  /**
   * S5 (HU-024): alerta SOS pendiente de envío — el instante del toque
   * capturado UNA vez (S4). Queda hasta que el servidor la confirme; ni un
   * 401, ni un sin conexión, ni una ventana vencida la descartan (S11).
   */
  sosPendiente: 'sos.pendiente.v1',
  /**
   * Modo guardia (S4): el interruptor PERSISTIDO del binario familiar. Al
   * abrir la app se reanuda si quedó activa y al cerrar sesión se apaga.
   * Sólo guarda el estado — `'true'` o `'false'` —; el token del cuidador
   * NUNCA vive acá (RG-3).
   */
  guardiaActiva: 'guardia.activa.v1',
} as const;

/**
 * Sesión del adulto mayor: desde HU-009 vive en `compartido/sesion` (S5).
 * El token va al Keystore —react-native-keychain— y aquí no queda copia:
 * bajo `CLAVES.sesionSenior` sólo se guarda el metadato no sensible
 * (`seniorId`, `timezone`).
 */
