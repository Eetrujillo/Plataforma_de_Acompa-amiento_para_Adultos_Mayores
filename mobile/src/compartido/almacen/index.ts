import { MMKV } from 'react-native-mmkv';

import type { Almacen } from './almacen';

/**
 * El barrel del almacén: el puerto, sus claves y la sesión salen de `almacen.ts`
 * y acá sólo se agrega el adaptador real. Sin este reenvío, `import … from
 * '../../compartido/almacen'` resuelve a este archivo y no encuentra el puerto.
 */
export * from './almacen';

/**
 * Adaptador real del almacén: MMKV.
 *
 * El puerto `Almacen` es la mitad testeable (el runner no tiene el módulo
 * nativo); esta fábrica es el único lugar que importa `react-native-mmkv`, y por
 * eso ningún test la toca.
 *
 * Deuda declarada (ver el veredicto de T7 en `odd/tasks/hu-018-rutina-dia.md`):
 * MMKV sin `encryptionKey` NO es un almacén cifrado. Hoy guarda sólo la copia de
 * la rutina (títulos y horas de actividades), que no es un secreto. La sesión
 * del adulto mayor —el JWT— **no** puede quedarse acá: cuando P10 (HU-009) la
 * escriba, la llave tiene que venir del Keystore de Android (p. ej.
 * `react-native-keychain`) y esa es una decisión de P10, no de esta pantalla.
 * No se inventa acá una llave fija: eso sería cifrado de mentira.
 */
export function crearAlmacen(): Almacen {
  const instancia = new MMKV({ id: 'acompanamiento.cache' });

  return {
    leer: clave => instancia.getString(clave) ?? null,
    escribir: (clave, valor) => {
      instancia.set(clave, valor);
    },
    borrar: clave => {
      instancia.delete(clave);
    },
  };
}
