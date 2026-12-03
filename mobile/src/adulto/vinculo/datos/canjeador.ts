import type { AxiosInstance } from 'axios';
import type { SobreQr } from '../dominio/sobreQr';

/**
 * La sesión que el canje entrega una sola vez (S3). El token de dispositivo
 * es el JWT que sostiene la sesión: esta sesión se guarda dominio
 * `compartido/sesion` —token en el Keystore, metadato en MMKV— y el canje no
 * la escribe por sí mismo.
 */
export interface DatosSesionCanjeada {
  token: string;
  seniorId: string;
  timezone: string;
}

export class CanjeFueraDeContrato extends Error {
  constructor() {
    super('la respuesta del canje no tiene la forma del contrato');
    this.name = 'CanjeFueraDeContrato';
  }
}

interface RespuestaDeCanje {
  token: string;
  senior: { id: string; timezone: string };
}

function esRespuestaDeCanje(valor: unknown): valor is RespuestaDeCanje {
  if (typeof valor !== 'object' || valor === null) {
    return false;
  }
  const sobre = valor as {
    token?: unknown;
    senior?: { id?: unknown; timezone?: unknown };
  };
  return (
    typeof sobre.token === 'string' &&
    typeof sobre.senior?.id === 'string' &&
    typeof sobre.senior.timezone === 'string' &&
    Object.keys(sobre.senior).length === 2
  );
}

export interface Canjeador {
  /**
   * Canjea una sola vez (S3): un intento, una llamada. El reintento no existe
   * en este nivel —ni automático ni invisible—: si falla, lo decide la
   * pantalla con una acción visible del adulto mayor.
   */
  canjear(sobre: SobreQr): Promise<DatosSesionCanjeada>;
}

/**
 * Puerto HTTP del canje público `POST /api/pairing/redeem`
 * (docs/pairing-api.md). La ruta no lleva sesión: el token del QR es la
 * credencial. El cuerpo es exactamente `{ token, acceptedTerms: true }` (S3):
 * la bandera del consentimiento —que la pantalla acceptó antes— es
 * obligatoria, y la evidencia (`acceptedTermsAt`, `termsVersion`, `ipAddress`)
 * la arma el servidor, no el cliente.
 */
export function crearCanjeador(cliente: AxiosInstance): Canjeador {
  return {
    async canjear(sobre: SobreQr): Promise<DatosSesionCanjeada> {
      const { data } = await cliente.post<unknown>('/api/pairing/redeem', {
        token: sobre.token,
        acceptedTerms: true,
      });
      if (!esRespuestaDeCanje(data)) {
        throw new CanjeFueraDeContrato();
      }
      return { token: data.token, seniorId: data.senior.id, timezone: data.senior.timezone };
    },
  };
}
