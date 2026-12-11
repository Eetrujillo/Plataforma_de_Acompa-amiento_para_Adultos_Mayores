import { useCallback, useRef, useState } from 'react';
import { ErrorDelContrato } from '../../../compartido/http/errores';
import type { DatosRegistro, RespuestaRegistro } from '../datos/puertoAutenticacion';
import { campoDeErrorRegistro, esClaveValida } from '../dominio/normalizar';

/**
 * Gancho del registro (P2). S4: el casillero de la Ley 1581 bloquea el
 * pedido —si está desmarcado no sale ninguna llamada de red— y, con C1,
 * no es un no-op silencioso: dice qué falta («Marcá la casilla para
 * continuar»). El cuerpo lleva `acceptedTerms: true` y nada más de
 * evidencia legal. S6: los tres 400 muestran su mensaje junto al campo que
 * corresponde. RF-2.1: la clave se ayuda en casa con la misma regla del
 * backend (el backend decide).
 */
export type EstadoRegistro =
  | { tipo: 'escribiendo' }
  | { tipo: 'enviando' }
  | { tipo: 'exito' }
  | {
      tipo: 'error';
      mensaje: string;
      campo: 'correo' | 'clave' | 'terminos' | null;
    };

/** RF-2.1: si la clave no llega, la frase guía el criterio del contrato. */
export const MENSAJE_CLAVE_LOCAL = 'La clave necesita al menos 8 caracteres, con una letra y un número.';

/** C1: lo que falta para seguir no es un no-op silencio, es una frase. */
export const MENSAJE_SIN_CONSENTIMIENTO = 'Marcá la casilla para continuar';

export interface OpcionesUseRegistroFamiliar {
  registrarme(datos: DatosRegistro): Promise<RespuestaRegistro>;
  /** 201 → el navegador lleva la pantalla pendiente (S5); nunca hay JWT. */
  alRegistrarme(respuesta: RespuestaRegistro): void;
}

export function useRegistroFamiliar(opciones: OpcionesUseRegistroFamiliar): {
  estado: EstadoRegistro;
  enviar(datos: {
    nombre: string;
    correo: string;
    clave: string;
    acepta: boolean;
  }): void;
  /** Deja el registro en casa al perder su pantalla (el navegador lo llama). */
  reiniciar(): void;
} {
  const [estado, setEstado] = useState<EstadoRegistro>({ tipo: 'escribiendo' });
  const enVuelo = useRef(false);

  const enviar = useCallback(
    (datos: { nombre: string; correo: string; clave: string; acepta: boolean }): void => {
      // S4: no hay consentimiento, no hay red. C1: tampoco silencio — se
      // dice qué falta, junto al casillero. Y tampoco doble envío.
      if (enVuelo.current) {
        return;
      }
      if (!datos.acepta) {
        setEstado({ tipo: 'error', mensaje: MENSAJE_SIN_CONSENTIMIENTO, campo: 'terminos' });
        return;
      }
      // RF-2.1: el cliente ayuda con la regla del backend antes de viajar.
      if (!esClaveValida(datos.clave)) {
        setEstado({ tipo: 'error', mensaje: MENSAJE_CLAVE_LOCAL, campo: 'clave' });
        return;
      }
      enVuelo.current = true;
      setEstado({ tipo: 'enviando' });
      opciones
        .registrarme({
          fullName: datos.nombre,
          email: datos.correo,
          password: datos.clave,
          acceptedTerms: true,
        })
        .then(respuesta => {
          enVuelo.current = false;
          setEstado({ tipo: 'exito' });
          opciones.alRegistrarme(respuesta);
        })
        .catch(error => {
          enVuelo.current = false;
          setEstado(estadoPor(error));
        });
    },
    [opciones],
  );

  /** El navegador lo llama al abandonar el registro: estado en casa. */
  const reiniciar = useCallback((): void => {
    enVuelo.current = false;
    setEstado({ tipo: 'escribiendo' });
  }, []);

  return { estado, enviar, reiniciar };
}

function estadoPor(error: unknown): EstadoRegistro {
  if (error instanceof ErrorDelContrato) {
    // S6: el mensaje sale del sobre (RG-2); el campo, del código del contrato.
    const campo = campoDeErrorRegistro(error.codigo);
    return { tipo: 'error', mensaje: error.message, campo };
  }
  const mensaje = error instanceof Error ? error.message : 'sin conexión';
  return { tipo: 'error', mensaje, campo: null };
}
