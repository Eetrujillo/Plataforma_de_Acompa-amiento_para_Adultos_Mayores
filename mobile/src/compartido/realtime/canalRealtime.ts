/**
 * El adaptador del canal realtime (P22 · T1): `socket.io-client` detrás del
 * puerto. JavaScript puro — sin binario nativo ni cambio en Android.
 *
 * El socket se abre SOLO cuando alguien se suscribe: nadie pide el canal al
 * abrir la app y el login no tiene nada que escuchar. La reconexión es del
 * TRANSPORTE — la biblioteca reintenta sola, acá no se gestiona — y el
 * puerto sólo informa el estado para que la pantalla lo diga y siga por
 * HTTP (S3, D3).
 *
 * El token NO se guarda (S9): el handshake lo pide a la sesión en CADA
 * intento — el manager vuelve a ejecutar la función `auth` al reconectar —,
 * igual que el interceptor HTTP lee la sesión en cada pedido
 * (`compartido/http/cliente.ts`), y no se loguea ni una vez.
 */
import type { PuertoRealtime } from './puertoRealtime';
import {
  EVENTO_DISPOSITIVO,
  EVENTO_SOS,
  type AvisoDispositivo,
  type AvisoSos,
  type EstadoCanal,
} from './puertoRealtime';

/** La cara del socket que el puerto necesita: la mínima para suscribirse. */
export interface SocketDelCanal {
  on(evento: string, escucha: (...argumentos: unknown[]) => void): unknown;
  off(evento: string, escucha: (...argumentos: unknown[]) => void): unknown;
}

/** Las opciones que el puerto le pone al handshake. */
export interface OpcionesDelCanal {
  /** El manager la repite en cada intento: el token se lee ahí, no antes. */
  auth(alContestar: (datos: { token: string }) => void): void;
}

/** `io` de `socket.io-client` encaja tal cual; los tests inyectan su doble. */
export type FabricaDeSocket = (url: string, opciones: OpcionesDelCanal) => SocketDelCanal;

export interface OpcionesRealtime {
  baseURL: string;
  /** La MISMA callback de sesión que usa el cliente HTTP. */
  sesion: () => { token: string } | null;
  abrir: FabricaDeSocket;
}

export function crearCanalRealtime({ baseURL, sesion, abrir }: OpcionesRealtime): PuertoRealtime {
  let socket: SocketDelCanal | null = null;
  let estadoDelCanal: EstadoCanal = 'reconectando';
  const sos = new Set<(aviso: AvisoSos) => void>();
  const dispositivo = new Set<(aviso: AvisoDispositivo) => void>();
  const canal = new Set<(estado: EstadoCanal) => void>();

  function notificarCanal(estado: EstadoCanal): void {
    estadoDelCanal = estado;
    for (const alCambiar of [...canal]) {
      alCambiar(estado);
    }
  }

  function asegurarSocket(): void {
    if (socket !== null) {
      return;
    }
    const abierto = abrir(baseURL, {
      auth: alContestar => {
        // S9: el token sale de la sesión EN ESTE INSTANTE — sin sesión el
        // handshake sale vacío y el servidor lo rechaza; acá no se guarda
        // ni se escribe en ningún lado.
        const actual = sesion();
        alContestar({ token: actual === null ? '' : actual.token });
      },
    });
    // Reconexión: la biblioteca la hace sola; acá sólo se informa (S3).
    abierto.on('connect', () => notificarCanal('conectado'));
    abierto.on('disconnect', () => notificarCanal('reconectando'));
    abierto.on('connect_error', (...argumentos: unknown[]) => {
      // S3: el handshake rechazado contesta UNAUTHORIZED — la sesión no
      // sirvió, no es una caída de red — y el puerto lo traduce a `sinCanal`
      // en vez de lanzar: un error del canal muere acá, nunca revienta a la
      // pantalla, que sigue leyendo por HTTP (D3).
      const causa = argumentos[0];
      const mensaje = causa instanceof Error ? causa.message : String(causa);
      notificarCanal(mensaje === 'UNAUTHORIZED' ? 'sinCanal' : 'reconectando');
    });
    abierto.on(EVENTO_SOS, (...argumentos: unknown[]) => {
      // S6: el sobre del evento es el del HTTP — sube tal cual, sin
      // re-escritura (RG-2). El error del transporte nunca llega acá: el
      // servidor emite con el mismo mapeo que el `GET`.
      const aviso = argumentos[0] as AvisoSos;
      for (const alRecibir of [...sos]) {
        alRecibir(aviso);
      }
    });
    abierto.on(EVENTO_DISPOSITIVO, (...argumentos: unknown[]) => {
      // HU-028 por venir: el mismo canal ya modela el aviso del dispositivo.
      const aviso = argumentos[0] as AvisoDispositivo;
      for (const alRecibir of [...dispositivo]) {
        alRecibir(aviso);
      }
    });
    socket = abierto;
  }

  return {
    suscribirAlSos(alRecibir: (aviso: AvisoSos) => void): () => void {
      asegurarSocket();
      sos.add(alRecibir);
      return () => {
        sos.delete(alRecibir);
      };
    },

    suscribirAlDispositivo(alRecibir: (aviso: AvisoDispositivo) => void): () => void {
      asegurarSocket();
      dispositivo.add(alRecibir);
      return () => {
        dispositivo.delete(alRecibir);
      };
    },

    suscribirAlCanal(alCambiar: (estado: EstadoCanal) => void): () => void {
      asegurarSocket();
      canal.add(alCambiar);
      // El estado que YA tiene el canal se entrega al suscribirse: una
      // pantalla que entra tarde no arranca adivinando.
      alCambiar(estadoDelCanal);
      return () => {
        canal.delete(alCambiar);
      };
    },
  };
}
