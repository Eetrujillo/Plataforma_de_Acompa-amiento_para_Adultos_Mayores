import { useMemo } from 'react';

import type { Almacen, SesionSenior } from '../../compartido/almacen';
import { crearAlmacen, leerSesion } from '../../compartido/almacen';
import { APP_URL } from '../../compartido/config';
import { crearCliente } from '../../compartido/http/cliente';
import { leerCumplidasLocales } from '../rutina/datos/almacenRutina';
import { crearRepositorioRutina, type RepositorioRutina } from '../rutina/datos/repositorioRutina';
import { useRutina, type EstadoRutina } from '../rutina/ui/useRutina';

/**
 * Composición del binario ADULTO MAYOR: el único lugar donde se atan los
 * adaptadores (MMKV, Axios) con los casos de uso de la pantalla. Los componentes
 * no eligen implementaciones, las reciben.
 *
 * Vive fuera de `ui/` a propósito: `PantallaRutina` es presentacional y no
 * importa módulos nativos, que es lo que la hace testeable en el runner.
 */
const almacen: Almacen = crearAlmacen();

/**
 * La zona por la que se rinde el día cuando todavía no hay perfil. No es una
 * decisión de negocio: el contrato resuelve el día en el `timezone` del perfil
 * (RG-5) y este valor sólo cubre el hueco de «sin sesión», que no dibuja rutina.
 */
const ZONA_POR_DEFECTO = 'America/Bogota';

/**
 * La sesión la escribe el canje del QR (P10, HU-009), nunca una pantalla: el
 * adulto mayor no tipea credenciales. Mientras P10 no exista esto devuelve
 * `null` y el navegador muestra la pantalla de «pedile a tu familiar que te
 * vincule», en vez de una rutina vacía que mienta.
 */
export function sesionActual(): SesionSenior | null {
  return leerSesion(almacen);
}

/**
 * Repositorio sin sesión: no inventa datos ni deja la pantalla colgada en
 * «cargando». Falla una vez y `useRutina` lo traduce a su estado de error, que
 * es el único que ofrece una salida.
 */
const REPOSITORIO_SIN_SESION: RepositorioRutina = {
  obtenerDelDia: () => Promise.reject(new Error('sin sesión de adulto mayor')),
};

export interface RutinaCompuesta {
  estado: EstadoRutina;
  recargar: () => void;
  cumplidas: ReadonlySet<string>;
  timezone: string;
}

/**
 * Hook de composición de P11. `cumplidas` sale del almacén local porque todavía
 * no hay backend donde escribir la marca (deuda R4-1): el backend de HU-019 la
 * expone como `completedAt` y ese día esta lectura se reemplaza por el campo del
 * contrato, sin cambiar la pantalla.
 */
export function USE_RUTINA(): RutinaCompuesta {
  const sesion = sesionActual();

  const repositorio = useMemo<RepositorioRutina>(() => {
    if (sesion === null) {
      return REPOSITORIO_SIN_SESION;
    }
    const cliente = crearCliente({ baseURL: APP_URL, sesion: () => sesion });
    return crearRepositorioRutina(cliente, sesion.seniorId);
  }, [sesion]);

  const { estado, recargar } = useRutina({ repositorio, almacen });

  return {
    estado,
    recargar,
    cumplidas: leerCumplidasLocales(almacen),
    timezone: sesion?.timezone ?? ZONA_POR_DEFECTO,
  };
}
