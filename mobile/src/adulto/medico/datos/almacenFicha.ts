import type { AlmacenSecretos } from '../../../compartido/sesion/puertoSecretos';
import { fichaDelCuerpo, type FichaMedica } from '../dominio/fichaMedica';

/**
 * P15 S4 — la copia local de la ficha NO va al almacén en claro: lleva
 * alergias, condiciones y medicación de una persona. Vive en el puerto de la
 * bóveda (`compartido/sesion`, `AlmacenSecretos`) respaldado por el Keystore
 * de Android con SU servicio (`SERVICIO_FICHA_MEDICA`), y se borra cuando el
 * teléfono queda desvinculado (`quitarSesion`/`servirSesion` la limpian).
 */
export interface CopiaFichaMedica {
  guardar(ficha: FichaMedica): Promise<void>;
  /** `null` es «no hay copia» — también si la guardada quedó corrupta: no se pinta media ficha. */
  leer(): Promise<FichaMedica | null>;
  /** La ficha se borra al desvincular el teléfono (decisión del round, L2). */
  borrar(): Promise<boolean>;
}

/**
 * El mismo valedor del contrato (`fichaDelCuerpo`) revisa lo que vuelve de la
 * bóveda: una copia que no sobrevivió entera vale `null`, nunca una ficha
 * con huecos que parezcan datos.
 */
export function crearCopiaFichaMedica(boveda: AlmacenSecretos): CopiaFichaMedica {
  return {
    async guardar(ficha) {
      await boveda.guardar(JSON.stringify(ficha));
    },

    async leer() {
      const crudo = await boveda.leer();
      if (crudo === null) {
        return null;
      }
      try {
        return fichaDelCuerpo(JSON.parse(crudo) as unknown);
      } catch {
        return null;
      }
    },

    async borrar() {
      return boveda.borrar();
    },
  };
}
