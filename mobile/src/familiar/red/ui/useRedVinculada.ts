import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  CuidadorVinculado,
  FamiliarVinculado,
  FalloRed,
  PuertoRedCuidadores,
} from '../datos/puertoRedCuidadores';

/**
 * Gancho de las dos listas de la cuenta (T5/S3 del `odd/tasks/rol-cuidador.md`):
 * «Cuidadores en mi lista» y «Familiares que te vincularon». La regla es la
 * del resto del binario: TODO lo que se muestra lo contesta el servidor —
 * la desvinculación es el DELETE (204 idempotente) y el refresco viene de
 * recargar las DOS listas, nada se quita a mano (S9). Los fallos llegan
 * tipados del puerto (`ResultadoRed`) con SU frase por código (RG-2); un
 * 401 `UNAUTHORIZED` avisa al navegador (S12).
 */

export type EstadoRedVinculada =
  | { tipo: 'cargando' }
  | { tipo: 'exito'; cuidadores: CuidadorVinculado[]; familiars: FamiliarVinculado[] }
  | { tipo: 'error'; mensaje: string }
  | { tipo: 'sesionVencida' };

export interface PuertosRedVinculada {
  red: PuertoRedCuidadores;
  /** S12: el navegador limpia la sesión y vuelve al login. */
  alSesionVencida(): void | Promise<void>;
}

/**
 * La frase de la carga: `UNAUTHORIZED` no es frase de pantalla (es la
 * salida al navegador); el resto cae genérico reintentable.
 */
function fraseDeCarga(fallo: FalloRed): string {
  if (fallo.clase === 'SIN_CONEXION') {
    return 'sin conexión';
  }
  return 'No pudimos cargar tu red. Probá de nuevo.';
}

function esSesionVencida(fallo: FalloRed): boolean {
  return fallo.clase === 'OTRO_ERROR' && fallo.codigo === 'UNAUTHORIZED';
}

/** La frase del DELETE de desvinculación, con el nombre de la persona. */
function fraseDeDesvincular(fallo: FalloRed, nombre: string): string {
  if (fallo.clase === 'NOT_FOUND') {
    return 'Ese cuidador ya no está en tu lista.';
  }
  if (fallo.clase === 'SIN_CONEXION') {
    return 'sin conexión';
  }
  return `No pudimos desvincular a ${nombre}. Probá de nuevo.`;
}

export function useRedVinculada(puertos: PuertosRedVinculada): {
  estado: EstadoRedVinculada;
  recargar(): Promise<void>;
  desvincular(caregiverId: string): Promise<void>;
} {
  const { red, alSesionVencida } = puertos;
  const [estado, setEstado] = useState<EstadoRedVinculada>({ tipo: 'cargando' });
  const vivo = useRef(true);
  const enVuelo = useRef(false);
  /** La última carga lograda: el nombre para la frase del fallo del DELETE. */
  const nombres = useRef(new Map<string, string>());

  useEffect(() => {
    return () => {
      vivo.current = false;
    };
  }, []);

  const cargarTodo = useCallback(async (): Promise<void> => {
    if (enVuelo.current) {
      return;
    }
    enVuelo.current = true;
    setEstado({ tipo: 'cargando' });
    // Las dos listas van juntas: el fallo de cualquiera es el fallo de la carga.
    const [cuidadores, familiars] = await Promise.all([
      red.listarCuidadoresVinculados(),
      red.listarFamiliarsVinculados(),
    ]);
    if (vivo.current) {
      const fallo = cuidadores.clase !== 'EXITO' ? cuidadores : familiars.clase !== 'EXITO' ? familiars : null;
      if (fallo !== null) {
        if (esSesionVencida(fallo)) {
          setEstado({ tipo: 'sesionVencida' });
          await alSesionVencida();
        } else {
          setEstado({ tipo: 'error', mensaje: fraseDeCarga(fallo) });
        }
      } else {
        const listaCuidadores = (cuidadores as { clase: 'EXITO'; datos: CuidadorVinculado[] }).datos;
        const listaFamiliars = (familiars as { clase: 'EXITO'; datos: FamiliarVinculado[] }).datos;
        nombres.current = new Map(
          listaCuidadores.map(cuidador => [cuidador.caregiverId, cuidador.fullName]),
        );
        setEstado({ tipo: 'exito', cuidadores: listaCuidadores, familiars: listaFamiliars });
      }
    }
    enVuelo.current = false;
  }, [red, alSesionVencida]);

  useEffect(() => {
    cargarTodo();
  }, [cargarTodo]);

  const desvincular = useCallback(
    async (caregiverId: string): Promise<void> => {
      const resultado = await red.desvincularCuidador(caregiverId);
      if (!vivo.current) {
        return;
      }
      if (resultado.clase === 'EXITO') {
        // El 204 ya escribió: la lista nueva lee DEL SERVIDOR (S9).
        await cargarTodo();
        return;
      }
      if (esSesionVencida(resultado)) {
        setEstado({ tipo: 'sesionVencida' });
        await alSesionVencida();
        return;
      }
      const nombre = nombres.current.get(caregiverId) ?? 'ese cuidador';
      setEstado({ tipo: 'error', mensaje: fraseDeDesvincular(resultado, nombre) });
    },
    [red, cargarTodo, alSesionVencida],
  );

  return { estado, recargar: cargarTodo, desvincular };
}
