/**
 * Fábrica de la composición falsa del navegador raíz. La suite está fuera
 * del glob de suites (`testPathIgnorePatterns` excluye `/__tests__/fabricas.ts$`)
 * y existe sólo para alimentar al `jest.mock` de
 * `familiar/navegador/__tests__/RaizFamiliar.test.tsx`, que no puede ver
 * variables del archivo de pruebas desde adentro de su fábrica.
 */
import { clienteMemoria } from './soporte';
import { crearAutenticacion } from '../../auth/datos/autenticacionApi';
import { crearPerfiles } from '../../perfiles/datos/perfilesApi';
import { crearPairing } from '../../pairing/datos/pairingApi';
import type { SesionFamiliar } from '../../../compartido/sesion/sesionFamiliar';

export function crearComposicionDePrueba(): Record<string, unknown> {
  const memoria = clienteMemoria();
  let sesion: SesionFamiliar | null = null;
  let retenido = false;
  let abridor: ((valor: SesionFamiliar | null) => void) | null = null;
  const puerta = new Promise<SesionFamiliar | null>(resolver => {
    abridor = resolver;
  });

  return {
    __esModule: true,
    leerSesion: () => (retenido ? puerta : Promise.resolve(sesion)),
    guardarSesion: async (nueva: SesionFamiliar) => {
      sesion = nueva;
    },
    borrarSesion: async () => {
      sesion = null;
    },
    AUTENTICACION: crearAutenticacion(memoria.cliente),
    PERFILES: crearPerfiles(memoria.cliente),
    PAIRING: crearPairing(memoria.cliente),
    // El reloj congelado sirve: ninguna ventana corre en estos recorridos.
    RELOJ: { ahora: () => 0 },
    PROGRAMADOR: {
      programar: () => () => undefined,
    },
    __dobles: {
      memoria,
      colocarSesion(nueva: SesionFamiliar): void {
        sesion = nueva;
      },
      sesion(): SesionFamiliar | null {
        return sesion;
      },
      retenerArranque(): void {
        retenido = true;
      },
      liberarArranque(): void {
        retenido = false;
        abridor?.(sesion);
      },
    },
  };
}
