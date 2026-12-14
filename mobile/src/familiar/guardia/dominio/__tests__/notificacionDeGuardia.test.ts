import type { AvisoDispositivo, AvisoSos } from '../../../../compartido/realtime/puertoRealtime';
import { notificacionDeGuardia } from '../notificacionDeGuardia';

/**
 * Dominio puro del modo guardia (S3): la decisión de notificar y el texto
 * viven acá y en ninguna otra pieza. El adaptador de Notifee es delgado y
 * el sobre del servidor manda: `activated` notifica, `attended` no, y la
 * desconexión del teléfono avisa que dejó de reportar.
 */

const ALERTA_ACTIVADA: AvisoSos = {
  kind: 'activated',
  alert: {
    id: '6710f2a41b2c3d4e5f607182',
    seniorId: '507f1f77bcf86cd799439011',
    status: 'ACTIVE',
    activatedAt: '2026-03-14T13:00:00.000Z',
    reportedAt: '2026-03-14T13:00:01.123Z',
  },
};

const ALERTA_ATENDIDA: AvisoSos = {
  kind: 'attended',
  alert: {
    id: '6710f2a41b2c3d4e5f607182',
    seniorId: '507f1f77bcf86cd799439011',
    status: 'ATTENDED',
    activatedAt: '2026-03-14T13:00:00.000Z',
    reportedAt: '2026-03-14T13:00:01.123Z',
    attendedBy: '507f1f77bcf86cd7994390aa',
    attendedAt: '2026-03-14T13:02:10.456Z',
  },
};

const DESCONEXION: AvisoDispositivo = {
  seniorId: '507f1f77bcf86cd799439011',
  lastSeenAt: '2026-03-14T12:30:00.000Z',
};

describe('notificacionDeGuardia · `sos:alert` (S3)', () => {
  it('`kind: activated` → sí notifica, con texto de SOS', () => {
    const decision = notificacionDeGuardia(ALERTA_ACTIVADA);

    expect(decision).not.toBeNull();
    expect(decision?.titulo).toBe('Emergencia SOS');
    expect(decision?.cuerpo).toBe(
      'Tu adulto mayor activó el botón de emergencia. Ábrela para ver la ubicación y atenderla.',
    );
  });

  it('`kind: attended` → NO notifica: la emergencia ya se atendió', () => {
    expect(notificacionDeGuardia(ALERTA_ATENDIDA)).toBeNull();
  });
});

describe('notificacionDeGuardia · `device:disconnected` (S3)', () => {
  it('sí notifica: el teléfono del adulto mayor dejó de reportar', () => {
    const decision = notificacionDeGuardia(DESCONEXION);

    expect(decision).not.toBeNull();
    expect(decision?.titulo).toBe('Teléfono sin reportar');
    expect(decision?.cuerpo).toBe(
      'El teléfono del adulto mayor dejó de reportar su actividad.',
    );
  });
});

describe('notificacionDeGuardia · identidad de la notificación', () => {
  it('la misma alerta siempre produce la MISMA identidad (para no duplicar avisos)', () => {
    const primera = notificacionDeGuardia(ALERTA_ACTIVADA);
    const segunda = notificacionDeGuardia({ ...ALERTA_ACTIVADA });

    expect(primera?.identidad).toBe(segunda?.identidad);
  });

  it('la identidad de la desconexión distingue perfil e instante', () => {
    const decision = notificacionDeGuardia(DESCONEXION);
    const otro = notificacionDeGuardia({ ...DESCONEXION, lastSeenAt: '2026-03-14T12:31:00.000Z' });

    expect(decision?.identidad).not.toBe(otro?.identidad);
  });

  it('la identidad del SOS y la del dispositivo son espacios distintos', () => {
    expect(notificacionDeGuardia(ALERTA_ACTIVADA)?.identidad).not.toBe(
      notificacionDeGuardia(DESCONEXION)?.identidad,
    );
  });
});
