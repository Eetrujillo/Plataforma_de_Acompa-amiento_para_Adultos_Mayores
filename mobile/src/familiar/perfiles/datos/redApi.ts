import type { AxiosInstance } from 'axios';
import { normalizarCorreo } from '../../auth/dominio/normalizar';
import type {
  AsignacionPrincipal,
  CuidadorVinculado,
  InvitacionEmitida,
  InvitacionPendiente,
  PuertoRed,
} from './puertoRed';

/**
 * Adaptador HTTP del puerto de la red de cuidadores (P8): el axios del
 * cliente compartido contra las rutas congeladas de `docs/seniors-api.md`
 * (HU-005, HU-011 y el desvincular de HU-012).
 *
 * RG-2: el cliente no interpreta ni re-escribe — los errores del sobre suben
 * tal cual como `ErrorDelContrato`, incluidos el `409 CURRENT_OWNER` y el
 * `404 SENIOR_NOT_FOUND`, con SU mensaje. RG-3: del token de la invitación no
 * queda nada en este módulo ni se registra nada — el contrato del listado
 * ni lo expone y el 202 sólo devuelve `expiresAt`.
 *
 * RF-8.1: el correo viaja normalizado (recorte y minúsculas — el MISMO
 * criterio `normalizarCorreo` de auth); la normalización no tiene nada que
 * ver con si la cuenta existe, y el 202 llega igual en los dos casos.
 */
export function crearRed(cliente: AxiosInstance): PuertoRed {
  return {
    async listarCuidadores(seniorId: string): Promise<CuidadorVinculado[]> {
      const respuesta = await cliente.get<{ caregivers: CuidadorVinculado[] }>(
        `/api/seniors/${seniorId}/caregivers`,
      );
      // El orden es el del servidor (vínculo más antiguo primero): ni se
      // reordena ni se filtra, igual que la lista de perfiles (S1).
      return respuesta.data.caregivers;
    },

    async invitar(seniorId: string, email: string): Promise<InvitacionEmitida> {
      const respuesta = await cliente.post<InvitacionEmitida>(`/api/seniors/${seniorId}/invitations`, {
        email: normalizarCorreo(email),
      });
      return respuesta.data;
    },

    async listarInvitaciones(seniorId: string): Promise<InvitacionPendiente[]> {
      const respuesta = await cliente.get<{ invitations: InvitacionPendiente[] }>(
        `/api/seniors/${seniorId}/invitations`,
      );
      return respuesta.data.invitations;
    },

    async revocarInvitacion(seniorId: string, invitationId: string): Promise<void> {
      // 204 No Content: fija `revokedAt` y no borra nada; el cuerpo no existe.
      await cliente.delete(`/api/seniors/${seniorId}/invitations/${invitationId}`);
    },

    async asignarPrincipal(seniorId: string, caregiverId: string): Promise<AsignacionPrincipal> {
      const respuesta = await cliente.put<AsignacionPrincipal>(`/api/seniors/${seniorId}/primary-caregiver`, {
        caregiverId,
      });
      return respuesta.data;
    },

    async desvincularCuidador(seniorId: string, caregiverId: string): Promise<void> {
      // 204 No Content: el vínculo pasa a REVOKED y no se borra nada.
      await cliente.delete(`/api/seniors/${seniorId}/caregivers/${caregiverId}`);
    },

    async desvincularDispositivo(seniorId: string): Promise<void> {
      // 204 No Content: la sesión del teléfono deja de valer (sessionVersion
      // sube) y `linkStatus` vuelve a 'PENDING'. Reintentar sobre lo ya
      // desvinculado también responde `204` sin efectos nuevos; el cuerpo
      // no existe en ninguno de los dos.
      await cliente.delete(`/api/seniors/${seniorId}/device`);
    },
  };
}

export type { PuertoRed };
