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
  rutinaDelDia: 'rutina.dia.v1',
  cumplidasLocales: 'rutina.cumplidas.v1',
} as const;

/** Sesión del adulto mayor: la emite el canje del QR (HU-009), no una pantalla. */
export interface SesionSenior {
  seniorId: string;
  token: string;
  timezone: string;
}

export function leerSesion(almacen: Almacen): SesionSenior | null {
  const crudo = almacen.leer(CLAVES.sesionSenior);
  if (crudo === null) {
    return null;
  }
  try {
    const sesion = JSON.parse(crudo) as Partial<SesionSenior>;
    if (!sesion.seniorId || !sesion.token || !sesion.timezone) {
      return null;
    }
    return { seniorId: sesion.seniorId, token: sesion.token, timezone: sesion.timezone };
  } catch {
    // Un valor corrupto no puede tumbar el arranque: se trata como sin sesión.
    return null;
  }
}

export function guardarSesion(almacen: Almacen, sesion: SesionSenior): void {
  almacen.escribir(CLAVES.sesionSenior, JSON.stringify(sesion));
}
