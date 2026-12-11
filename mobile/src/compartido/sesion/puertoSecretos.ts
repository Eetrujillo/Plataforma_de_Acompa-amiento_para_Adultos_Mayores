/**
 * Puerto del almacén de secretos del adulto mayor (S5): un lugar respaldado
 * por el Keystore de Android donde vive el token de dispositivo y sólo el
 * token. El puerto es la mitad testeable; el adaptador real (react-native
 * keychain) es la fábrica de `adaptadorKeychain.ts`, que ningún test toca.
 */
export interface AlmacenSecretos {
  /** Guarda el token en claro: el almacén es el único sitio autorizado a tenerlo. */
  guardar(token: string): Promise<void>;
  /** Devuelve el token, o `null` si no hay nada guardado. */
  leer(): Promise<string | null>;
  /** Borra el token: `true` si había algo que borrar. */
  borrar(): Promise<boolean>;
}

/** Doble en memoria para tests del puerto y de la composición de la sesión. */
export function crearAlmacenSecretosEnMemoria(): AlmacenSecretos {
  let token: string | null = null;

  return {
    guardar: async nuevo => {
      token = nuevo;
    },
    leer: async () => token,
    borrar: async () => {
      const habia = token !== null;
      token = null;
      return habia;
    },
  };
}
