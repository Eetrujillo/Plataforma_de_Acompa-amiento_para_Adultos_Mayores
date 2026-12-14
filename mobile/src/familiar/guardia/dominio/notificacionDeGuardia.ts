import type {
  AvisoDispositivo,
  AvisoSos,
} from '../../../compartido/realtime/puertoRealtime';

/**
 * Dominio puro del modo guardia (T1 · S3): dado un aviso del canal
 * realtime decide si se notifica y con qué texto. Ni el adaptador de
 * Notifee ni el gancho deciden nada — ambos sólo obedecen esta función, y
 * las tres ramas del contrato (S3) viven acá, testeadas:
 *
 * - `sos:alert` con `kind: 'activated'` → sí notifica, con aviso de SOS;
 * - `sos:alert` con `kind: 'attended'` → no notifica;
 * - `device:disconnected` → sí notifica: el teléfono dejó de reportar.
 */

/** La decisión del dominio: qué se muestra y bajo qué identidad. */
export interface NotificacionDeGuardia {
  titulo: string;
  cuerpo: string;
  /**
   * La clave estable del aviso (`sos:<id>` o `dispositivo:<seniorId>:<hora>`).
   * El adaptador la usa para no repetir el mismo aviso cuando el gancho del
   * panel y la tarea del servicio — los dos oyentes de la guardia viva —
   * reciben el mismo evento del canal.
   */
  identidad: string;
}

/**
 * El texto de la emergencia NO sabe el nombre del perfil: el sobre del
 * evento trae el `seniorId` y resover nombres es de la pantalla, no de una
 * notificación que puede nacer con el árbol de React muerto. El título y
 * el cuerpo dicen el hecho, y el centro de alertas ya muestra el resto.
 */
export function notificacionDeGuardia(
  aviso: AvisoSos | AvisoDispositivo,
): NotificacionDeGuardia | null {
  if ('kind' in aviso) {
    // S3: `attended` no notifica — la emergencia ya se atendió.
    if (aviso.kind !== 'activated') {
      return null;
    }
    return {
      titulo: 'Emergencia SOS',
      cuerpo:
        'Tu adulto mayor activó el botón de emergencia. Ábrela para ver la ubicación y atenderla.',
      identidad: `sos:${aviso.alert.id}`,
    };
  }
  return {
    titulo: 'Teléfono sin reportar',
    cuerpo: 'El teléfono del adulto mayor dejó de reportar su actividad.',
    identidad: `dispositivo:${aviso.seniorId}:${aviso.lastSeenAt}`,
  };
}
