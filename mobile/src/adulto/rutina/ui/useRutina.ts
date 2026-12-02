import { useCallback, useEffect, useState } from 'react';
import type { Almacen } from '../../../compartido/almacen/almacen';
import type { Actividad } from '../dominio/Actividad';
import { guardarRutina, leerRutinaGuardada } from '../datos/almacenRutina';
import type { RepositorioRutina } from '../datos/repositorioRutina';

/** Los cuatro estados de RG-4, con el matiz de SN-13 en `desactualizada`. */
export type EstadoRutina =
  | { tipo: 'cargando' }
  | { tipo: 'lista'; dia: string; actividades: Actividad[]; desactualizada: boolean }
  | { tipo: 'vacio'; dia: string; desactualizada: boolean }
  | { tipo: 'error' };

export interface DependenciasRutina {
  repositorio: RepositorioRutina;
  almacen: Almacen;
}

function desdeElSobre(dia: string, actividades: Actividad[], desactualizada: boolean): EstadoRutina {
  return actividades.length === 0
    ? { tipo: 'vacio', dia, desactualizada }
    : { tipo: 'lista', dia, actividades, desactualizada };
}

/** SN-13: arranca con lo que haya en el almacén, sin esperar a la red. */
function estadoInicial(almacen: Almacen): EstadoRutina {
  const guardada = leerRutinaGuardada(almacen);
  return guardada === null
    ? { tipo: 'cargando' }
    : desdeElSobre(guardada.date, guardada.activities, true);
}

export function useRutina({ repositorio, almacen }: DependenciasRutina): {
  estado: EstadoRutina;
  recargar: () => void;
} {
  const [estado, setEstado] = useState<EstadoRutina>(() => estadoInicial(almacen));
  const [intento, setIntento] = useState(0);

  const recargar = useCallback(() => {
    setIntento(previo => previo + 1);
  }, []);

  useEffect(() => {
    let vigente = true;

    const cargar = async (): Promise<void> => {
      try {
        const respuesta = await repositorio.obtenerDelDia();
        if (!vigente) {
          return;
        }
        guardarRutina(almacen, respuesta);
        setEstado(desdeElSobre(respuesta.date, respuesta.activities, false));
      } catch {
        if (!vigente) {
          return;
        }
        // Con copia local se sigue mostrando la rutina (SN-13); sin copia, hay
        // un solo error y una sola salida.
        setEstado(previo =>
          previo.tipo === 'lista' || previo.tipo === 'vacio'
            ? { ...previo, desactualizada: true }
            : { tipo: 'error' },
        );
      }
    };

    cargar();

    return () => {
      vigente = false;
    };
  }, [almacen, repositorio, intento]);

  return { estado, recargar };
}
