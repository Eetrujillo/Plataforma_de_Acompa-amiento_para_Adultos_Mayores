import { useEffect, useRef, useState } from 'react';

/**
 * Puerto de tiempo (S8, T7): la cuenta regresiva se impulsa con un reloj y
 * un programador inyectados. La composición pasa el sistema; las pruebas
 * pasan sus dobles. Así la ventana bloqueada es determinística y no hay
 * ninguna rueda de reintentos en segundo plano.
 */
export interface Reloj {
  ahora(): number;
}

export interface Programador {
  /** Programa un vencimiento; devuelve la cancelación. */
  programar(ms: number, alVencer: () => void): () => void;
}

function restanteDe(venceEn: number, reloj: Reloj): number {
  return Math.max(0, Math.ceil((venceEn - reloj.ahora()) / 1000));
}

/**
 * Cuenta regresiva visible (S8): los segundos que faltan, o `null` si no
 * hay ventana. El botón que la pantalla bloquea se libera cuando llega a
 * cero; nunca reintentando por detrás — el tic sólo dibuja.
 */
export function useCuentaRegresiva(
  segundos: number | null,
  reloj: Reloj,
  programador: Programador,
): number | null {
  const [restante, setRestante] = useState<number | null>(() => segundos);
  const cancelar = useRef<(() => void) | null>(null);

  useEffect(() => {
    cancelar.current?.();
    cancelar.current = null;
    if (segundos === null) {
      setRestante(null);
      return undefined;
    }
    const venceEn = reloj.ahora() + segundos * 1000;
    setRestante(segundos);
    const tic = (): void => {
      const quedan = restanteDe(venceEn, reloj);
      setRestante(quedan === 0 ? null : quedan);
      if (quedan > 0) {
        cancelar.current = programador.programar(1_000, tic);
      }
    };
    cancelar.current = programador.programar(1_000, tic);
    return () => {
      cancelar.current?.();
      cancelar.current = null;
    };
    // El reloj y el programador son estables en composición y en pruebas.
  }, [segundos, reloj, programador]);

  return restante;
}

/** «15:00» de la ventana de bloqueo, «1:00:00» de la hora de reenvío. */
export function formatoRestante(segundos: number): string {
  const horas = Math.floor(segundos / 3600);
  const minutos = Math.floor((segundos % 3600) / 60);
  const restos = segundos % 60;
  const par = (n: number): string => String(n).padStart(2, '0');
  return horas > 0 ? `${horas}:${par(minutos)}:${par(restos)}` : `${minutos}:${par(restos)}`;
}
