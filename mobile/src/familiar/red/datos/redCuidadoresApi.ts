import type { AxiosInstance } from 'axios';
import {
  falloDeRed,
  type AsignacionCuidador,
  type AsignacionEnEspacioCuidador,
  type CredencialQrRed,
  type CuidadorVinculado,
  type FamiliarVinculado,
  type ResultadoRed,
} from '../dominio/redCuidadores';
import type { PuertoRedCuidadores } from './puertoRedCuidadores';

/** El tipo del puerto viaja con el adaptador, como en `perfiles/datos/redApi.ts`. */
export type { PuertoRedCuidadores };

/**
 * Adaptador HTTP del puerto de la red de cuidadores (T3, specs S3/S4/S6 del
 * `odd/tasks/rol-cuidador.md`): el axios del cliente compartido contra las
 * rutas congeladas de `docs/pairing-api.md` § red de cuidadores y
 * `docs/seniors-api.md` § asignaciones.
 *
 * RG-2: el cliente no interpreta ni re-escribe los errores — cada operación
 * captura el error del sobre y lo traduce por `error.code` a un `FalloRed`
 * (`falloDeRed`, en `dominio/redCuidadores.ts`); NINGUNA operación lanza por
 * un error del servidor. La sesión la inyecta el interceptor del cliente
 * compartido: el cuidador y el familiar de cada ruta son SIEMPRE los de la
 * sesión, ningún id sale del cuerpo.
 *
 * La validación del sobre del QR (`validarSobreQrRed`) es previa a este
 * adaptador: acá llega sólo el token ya validado por la pantalla.
 */

/** El sobre `{ id, fullName, linkedAt }` del contrato, antes del mapeo de la relación. */
interface MiembroDeRed {
  id: string;
  fullName: string;
  linkedAt: string;
}

/** La lista del familiar/cuidador llega con `id`; el dominio nombra la relación. */
function miembroDeRed(miembro: MiembroDeRed): { fullName: string; linkedAt: string } {
  return { fullName: miembro.fullName, linkedAt: miembro.linkedAt };
}

/** Lee el sobre `{ assignment }` de las rutas de asignaciones. */
function asignacionDe(sobre: { assignment: AsignacionCuidador }): AsignacionCuidador {
  return sobre.assignment;
}

export function crearRedCuidadores(cliente: AxiosInstance): PuertoRedCuidadores {
  return {
    async emitirQrPropio(): Promise<ResultadoRed<CredencialQrRed>> {
      try {
        // Emitir y REgenerar es el MISMO POST y no acepta ningún campo del cuerpo.
        const respuesta = await cliente.post<CredencialQrRed>('/api/network/qr');
        return { clase: 'EXITO', datos: respuesta.data };
      } catch (error: unknown) {
        return falloDeRed(error);
      }
    },

    async listarCuidadoresVinculados(): Promise<ResultadoRed<CuidadorVinculado[]>> {
      try {
        const respuesta = await cliente.get<{ caregivers: MiembroDeRed[] }>('/api/network/caregivers');
        return {
          clase: 'EXITO',
          datos: respuesta.data.caregivers.map(cuidador => ({
            ...miembroDeRed(cuidador),
            caregiverId: cuidador.id,
          })),
        };
      } catch (error: unknown) {
        return falloDeRed(error);
      }
    },

    async listarFamiliarsVinculados(): Promise<ResultadoRed<FamiliarVinculado[]>> {
      try {
        const respuesta = await cliente.get<{ familiars: MiembroDeRed[] }>('/api/network/familiars');
        return {
          clase: 'EXITO',
          datos: respuesta.data.familiars.map(familiar => ({
            ...miembroDeRed(familiar),
            familiarId: familiar.id,
          })),
        };
      } catch (error: unknown) {
        return falloDeRed(error);
      }
    },

    async canjearQrDelFamiliar(
      token: string,
      opciones: { acceptedTerms: boolean },
    ): Promise<ResultadoRed<FamiliarVinculado>> {
      try {
        // El cuerpo es exactamente el del contrato: el cuidador es el de la
        // sesión y la evidencia la arma el servidor, no el cliente.
        const respuesta = await cliente.post<{ familiar: MiembroDeRed }>('/api/network/redeem', {
          token,
          acceptedTerms: opciones.acceptedTerms,
        });
        return {
          clase: 'EXITO',
          datos: {
            ...miembroDeRed(respuesta.data.familiar),
            familiarId: respuesta.data.familiar.id,
          },
        };
      } catch (error: unknown) {
        return falloDeRed(error);
      }
    },

    async desvincularCuidador(caregiverId: string): Promise<ResultadoRed<void>> {
      try {
        // 204 No Content: desactivar, nunca borrar; reintento idempotente.
        await cliente.delete(`/api/network/caregivers/${caregiverId}`);
        return { clase: 'EXITO', datos: undefined };
      } catch (error: unknown) {
        return falloDeRed(error);
      }
    },

    async listarEspacioCuidador(): Promise<ResultadoRed<AsignacionEnEspacioCuidador[]>> {
      try {
        const respuesta = await cliente.get<{ assignments: AsignacionEnEspacioCuidador[] }>(
          '/api/network/assignments',
        );
        return { clase: 'EXITO', datos: respuesta.data.assignments };
      } catch (error: unknown) {
        return falloDeRed(error);
      }
    },

    async listarAsignacionesDelPerfil(seniorId: string): Promise<ResultadoRed<AsignacionCuidador[]>> {
      try {
        const respuesta = await cliente.get<{ assignments: AsignacionCuidador[] }>(
          `/api/seniors/${seniorId}/assignments`,
        );
        return { clase: 'EXITO', datos: respuesta.data.assignments };
      } catch (error: unknown) {
        return falloDeRed(error);
      }
    },

    async asignarCuidador(
      seniorId: string,
      caregiverId: string,
    ): Promise<ResultadoRed<AsignacionCuidador>> {
      try {
        // La confianza nace apagada en el servidor: el cuerpo sólo lleva el cuidador.
        const respuesta = await cliente.post<{ assignment: AsignacionCuidador }>(
          `/api/seniors/${seniorId}/assignments`,
          { caregiverId },
        );
        return { clase: 'EXITO', datos: asignacionDe(respuesta.data) };
      } catch (error: unknown) {
        return falloDeRed(error);
      }
    },

    async cambiarConfianza(
      seniorId: string,
      caregiverId: string,
      trusted: boolean,
    ): Promise<ResultadoRed<AsignacionCuidador>> {
      try {
        const respuesta = await cliente.put<{ assignment: AsignacionCuidador }>(
          `/api/seniors/${seniorId}/assignments/${caregiverId}`,
          { trusted },
        );
        return { clase: 'EXITO', datos: asignacionDe(respuesta.data) };
      } catch (error: unknown) {
        return falloDeRed(error);
      }
    },

    async desasignarCuidador(seniorId: string, caregiverId: string): Promise<ResultadoRed<void>> {
      try {
        // 204 No Content: queda REMOVED con su historia; reintento idempotente.
        await cliente.delete(`/api/seniors/${seniorId}/assignments/${caregiverId}`);
        return { clase: 'EXITO', datos: undefined };
      } catch (error: unknown) {
        return falloDeRed(error);
      }
    },
  };
}
