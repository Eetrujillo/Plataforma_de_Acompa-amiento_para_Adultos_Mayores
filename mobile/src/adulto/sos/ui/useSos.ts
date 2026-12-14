import { useCallback, useEffect, useRef, useState } from 'react';
import { ErrorDelContrato } from '../../../compartido/http/errores';
import type { Almacen } from '../../../compartido/almacen/almacen';
import type { PuertoSos } from '../datos/repositorioSos';
import {
  ESPERAS_DE_REINTENTO_SOS_MS,
  encolarSos,
  esDespachable,
  leerColaSos,
  marcarSosNoEnviada,
  retirarSos,
  type SosEnCola,
} from '../datos/colaSos';
import { aInstanteContrato } from '../dominio/instante';
import { MS_PRESION_SOSTENIDA, restaPresion, type PlanPresion } from '../dominio/presion';
import type { AlertaSos } from '../dominio/alerta';
import {
  esMedicion,
  type MedidorUbicacion,
  type MedicionUbicacion,
} from '../../ubicacion/dominio/medicion';

/** S5: la frase exacta del contrato para «sin conexión, reintenta». */
const FRASE_SIN_CONEXION = 'Sin conexión. Reintentando…';
/** S11: la única salida que el adulto tiene con la sesión vencida (HU-009). */
const FRASE_REVINCULAR = 'Pídele a tu familiar un QR nuevo.';
/** S5: fuera de la ventana el rechazo es seguro: se queda y se dice. */
const FRASE_COLA_VIEJA = 'La alerta lleva más de un día pendiente.';
/**
 * Decisión del dueño del producto: sin vínculo el SOS no promete lo que no
 * puede cumplir. La frase es del producto — voseo, sin códigos ni ids — y
 * vive acá con las demás.
 */
const FRASE_SIN_VINCULO = 'Todavía no estás vinculado.';
/**
 * S5: la frase de reinicio para lo que ya quedó marcado como no enviado —
 * el mensaje del sobre se dijo en su momento; lo que sobrevive al reinicio
 * es la marca, y la marca también se dice.
 */
const FRASE_NO_ENVIADA = 'Una alerta no pudo enviarse.';

/** Cada cuanto el contador del texto refresca mientras la prensa corre. */
const TICK_PRESION_MS = 200;

/**
 * Los estados visibles del SOS (S3, S5, S7, S9). `pendiente` es la alerta
 * persistida que aún no confirma el servidor; `frase` dice por qué (del
 * sobre del contrato, por `code` — nunca inventada, S12).
 *
 * `sinVinculo` es la decisión del dueño del producto: sin vínculo el toque
 * no encola ni reintenta — una alerta que no puede salir no se guarda, la
 * promesa de «pendiente» sería falsa — y la pantalla lo dice con su frase.
 */
export type EstadoSos =
  | { tipo: 'reposo' }
  | { tipo: 'presionando'; restaMs: number }
  | { tipo: 'activa'; alerta: AlertaSos }
  | { tipo: 'pendiente'; frase: string | null }
  | { tipo: 'sinVinculo'; frase: string };

/**
 * S12: el texto sale del sobre por `code`. Un 401 conserva la cola y agrega
 * la única salida del adulto: volver a vincular (S11). Lo que no es del
 * contrato lleva el genérico, no una frase nueva.
 */
function fraseDeRechazo(error: unknown): string {
  if (error instanceof ErrorDelContrato) {
    return error.codigo === 'UNAUTHORIZED'
      ? `${error.message}. ${FRASE_REVINCULAR}`
      : error.message;
  }
  return FRASE_SIN_CONEXION;
}

/**
 * S5: la frase de la cola que ya no tiene salida — algo marcado como no
 * enviado, o algo fuera de la ventana del contrato. El mensaje del sobre se
 * dijo en su momento; si sobrevivió la marca, la marca también se dice.
 */
function fraseDeColaSinSalida(cola: SosEnCola[], mensajeMarcado: string | null): string {
  const hayMarcada = cola.some(item => item.noEnviada === true);
  return hayMarcada ? (mensajeMarcado ?? FRASE_NO_ENVIADA) : FRASE_COLA_VIEJA;
}

/**
 * S5: el único rechazo que es para siempre. El contrato le dice no a ESA
 * alerta — `activatedAt` de más de 24 h en el pasado (docs/sos-api.md) — y
 * lo repetiría en cada reintento: se marca, se dice y no se vuelve a mandar.
 * Todo otro rechazo (401, 403, 404, 5xx, sin red) es del momento, no de la
 * alerta: la alerta se queda en cola.
 */
function esRechazoParaSiempre(error: unknown): error is ErrorDelContrato {
  return error instanceof ErrorDelContrato && error.codigo === 'INVALID_ACTIVATED_AT';
}

/** Firma del timer inyectable: agenda y devuelve cómo cancelar. */
export type Programador = (ejecutar: () => void, ms: number) => () => void;

function agendarConTimeout(ejecutar: () => void, ms: number): () => void {
  const id = setTimeout(ejecutar, ms);
  return () => clearTimeout(id);
}

export interface DependenciasSos {
  sos: PuertoSos;
  almacen: Almacen;
  /** Reloj inyectado (patrón de `useRutina`): el instante no se lee solo. */
  reloj?: () => number;
  /** Timer explícito e inyectable: ninguna prueba espera tiempo real. */
  programar?: Programador;
  /**
   * HU-027 (S6): el medidor del teléfono, opcional — mientras mide, la
   * prensa corre. Si la medición no llega, la alerta sale IGUAL: el SOS
   * nunca espera por nada (SN-10). Sin medidor, el comportamiento es el de
   * siempre: la alerta sin coordenadas es válida y completa.
   */
  medidor?: MedidorUbicacion;
  /**
   * Decisión del dueño del producto, EXPLÍCITA por la composición — nunca
   * una heurística sobre el error del puerto: sin vínculo el toque no
   * encola y no reintenta. Una alerta que no puede salir no se guarda:
   * la promesa de «pendiente» sería falsa y el reintento eterno la dejaría
   * dicha de por vida. El botón no se esconde ni se deshabilita (SN-10).
   * Al vincularse, la cola existente se comporta como hoy.
   */
  sinVinculo?: boolean;
}

export interface SosEnMarcha {
  estado: EstadoSos;
  /** onPressIn del botón (S2). */
  iniciarPresion: () => void;
  /** onPressOut del botón: soltar antes cancela SIN mensaje (S3). */
  soltarPresion: () => void;
}

/**
 * P14 · el orquestador del botón del SOS. La prensa se mide acá con el timer
 * inyectado; al completarse (S2) el instante se captura UNA vez (S4), se
 * persiste ANTES de la red (S5) y la cola reenvía con espera creciente sin
 * descartarse jamás, ni siquiera con un 401 (S11).
 */
export function useSos({
  sos,
  almacen,
  reloj = Date.now,
  programar = agendarConTimeout,
  medidor,
  sinVinculo = false,
}: DependenciasSos): SosEnMarcha {
  const relojRef = useRef(reloj);
  const programarRef = useRef(programar);
  relojRef.current = reloj;
  programarRef.current = programar;

  const [estado, setEstado] = useState<EstadoSos>({ tipo: 'reposo' });

  /** El plan de la prensa vive en un ref: los timers no lo cambian. */
  const planRef = useRef<PlanPresion>({ tipo: 'reposo' });
  const canceladoresPrensaRef = useRef<Array<() => void>>([]);
  const mandandoRef = useRef(false);
  const vivoRef = useRef(true);

  /**
   * S4: el reloj de la espera creciente. Cada fallo de red suma; una
   * entrega vuelve la cuenta a cero — el toque de hoy no paga los fallos
   * de ayer —.
   */
  const fallosRef = useRef(0);
  /**
   * S4: el turno de la fila. Con cada fallo avanza y con una entrega vuelve
   * a la cabeza: la alerta que no arranca no vuelve a ser la primera de la
   * fila para siempre — la siguiente sale aunque la primera siga esperando
   * red (RF-14.5: la emergencia nunca depende de otra).
   */
  const turnoRef = useRef(0);
  /**
   * S5: el mensaje del sobre con el que la cola quedó marcada como no
   * enviada en esta sesión. Al reiniciar la app sólo sobrevive la marca,
   * y la marca también se dice (FRASE_NO_ENVIADA).
   */
  const fraseNoEnviadaRef = useRef<string | null>(null);

  /**
   * S4: la espera crece con cada fallo seguido y vuelve a arrancar con una
   * entrega. Nunca hay último intento: al tope de la escala se queda.
   */
  const espera = (): number => {
    const indice = Math.min(fallosRef.current - 1, ESPERAS_DE_REINTENTO_SOS_MS.length - 1);
    return ESPERAS_DE_REINTENTO_SOS_MS[indice] ?? ESPERAS_DE_REINTENTO_SOS_MS[0]!;
  };

  /**
   * S5: decir la cola que ya no tiene salida. La emergencia que no salió
   * se dice, no se borra.
   */
  const decirNoEnviada = useCallback(() => {
    const cola = leerColaSos(almacen);
    if (cola.length === 0) {
      return;
    }
    // El estado queda pendiente: la cola no está vacía, sólo hay cosas que
    // ya no pueden salir — y eso se dice en pantalla (S5).
    setEstado(previo =>
      previo.tipo === 'pendiente'
        ? { ...previo, frase: fraseDeColaSinSalida(cola, fraseNoEnviadaRef.current) }
        : previo,
    );
  }, [almacen]);

  /**
   * HU-027 (S6): la medición que corre MIENTRAS la prensa está sostenida.
   * El resultado queda en el ref cuando llega; al completarse, si ya llegó,
   * viaja con la alerta — si no, la alerta sale sin ella: nunca se espera
   * una medición y NUNCA se finge una. No se persiste (S8): una medición
   * se usa en el toque y se olvida.
   */
  const medicionRef = useRef<MedicionUbicacion | undefined>(undefined);

  const cancelarPrensa = useCallback(() => {
    for (const cancelar of canceladoresPrensaRef.current) {
      cancelar();
    }
    canceladoresPrensaRef.current = [];
  }, []);

  const enviar = useCallback(
    (conLocation?: MedicionUbicacion, instanteDelToque?: string) => {
      if (!vivoRef.current || mandandoRef.current) {
        return;
      }
      const cola = leerColaSos(almacen);
      if (cola.length === 0) {
        return;
      }
      // S4: la fila es la cola entera, no su cabeza. Las que ya no pueden
      // salir (no enviada, o fuera de la ventana del contrato) no ocupan
      // turno ni frenan a las que sí.
      const despachables = cola.filter(item => esDespachable(item, relojRef.current()));
      if (despachables.length === 0) {
        // S5: nada despachable y cola no vacía: se dice, no se borra. Y el
        // pin S8 de HU-030 (main): una alerta encolada NUNCA se descarta —
        // ni por la ventana vencida — y la cadena de reintentos sigue: si
        // el reloj vuelve a entrar en la ventana, este mismo reintento la
        // entrega con su instante original (S4).
        decirNoEnviada();
        programarRef.current(enviar, espera());
        return;
      }
      // S4: el turno rota entre las despachables. La que acaba de fallar no
      // vuelve a ser la primera de la fila: la siguiente sale aunque la
      // primera siga esperando (RF-14.5).
      const turno = despachables[turnoRef.current % despachables.length];
      if (turno === undefined) {
        return;
      }
      const objetivo = turno;
      mandandoRef.current = true;
      // RF-14.4: el instante es SIEMPRE el del toque original, jamás el del
      // reintento. HU-027 (S8): la medición viaja una sola vez y sólo si
      // esta alerta ES el toque — los reintentos y las demás alertas de la
      // cola salen sin ella (las coordenadas no se persisten nunca).
      const esElToque =
        instanteDelToque !== undefined && objetivo.activatedAt === instanteDelToque;
      sos
        .activar(objetivo.activatedAt, esElToque ? conLocation : undefined)
        .then(alerta => {
          mandandoRef.current = false;
          if (!vivoRef.current) {
            return;
          }
          // S5/S7: la respuesta del contrato retira SÓLO la servida, por su
          // instante — con el turno rotando, la servida no siempre es la
          // cabeza. Lo que queda conserva su orden, incluida la no enviada.
          retirarSos(almacen, objetivo.activatedAt);
          // Una entrega vuelve la espera y el turno a arrancar.
          fallosRef.current = 0;
          turnoRef.current = 0;
          const restante = leerColaSos(almacen);
          if (restante.length === 0) {
            setEstado({ tipo: 'activa', alerta });
            return;
          }
          if (restante.some(item => esDespachable(item, relojRef.current()))) {
            setEstado({ tipo: 'pendiente', frase: null });
            programarRef.current(enviar, espera());
          } else {
            // S5: ya no queda nada despachable — lo que queda se dice.
            decirNoEnviada();
          }
        })
        .catch((error: unknown) => {
          mandandoRef.current = false;
          if (!vivoRef.current) {
            return;
          }
          if (esRechazoParaSiempre(error)) {
            // S5: 400 INVALID_ACTIVATED_AT para siempre — el contrato
            // rechazaría esta alerta en cada reintento. Se deja de
            // reintentar, se marca en la cola y se dice con el mensaje del
            // sobre. NUNCA se borra: el registro de una emergencia es lo
            // último que este cliente tira.
            marcarSosNoEnviada(almacen, objetivo.activatedAt);
            fraseNoEnviadaRef.current = error.message;
            setEstado({ tipo: 'pendiente', frase: error.message });
            // S4: el rechazo es de ESTA alerta, no de la red: la siguiente
            // despachable sale en el acto, sin esperar el reintento.
            enviar();
            return;
          }
          // S5/S11: fracasar no descarta nada — ni siquiera un 401. La
          // espera crece con cada fallo seguido y el turno pasa a la
          // siguiente: ninguna alerta espera detrás de otra que no arranca.
          fallosRef.current += 1;
          turnoRef.current += 1;
          setEstado({ tipo: 'pendiente', frase: fraseDeRechazo(error) });
          programarRef.current(enviar, espera());
        });
    },
    [almacen, sos, decirNoEnviada],
  );

  const completar = useCallback(() => {
    cancelarPrensa();
    planRef.current = { tipo: 'reposo' };
    // Decisión del dueño del producto: sin vínculo el SOS no finge. Una
    // alerta que no puede salir no se guarda — la promesa de «pendiente»
    // sería falsa y el adulto la vería de por vida con un reintento que
    // nunca tiene salida —: nada entra en la cola y nada se reprograma.
    // La pantalla lo dice con la frase del producto.
    if (sinVinculo) {
      setEstado({ tipo: 'sinVinculo', frase: FRASE_SIN_VINCULO });
      return;
    }
    // S4: el instante se captura UNA VEZ, cuando la presión se COMPLETA.
    // Los reintentos reusan esta marca, jamás la de su propio reloj.
    const instante = aInstanteContrato(relojRef.current());
    encolarSos(almacen, instante);
    // HU-027 (S6): la medición del toque viaja si llegó a tiempo y sólo una
    // vez — el reintento de la cola sale sin ella (nada persistido, S8).
    const medicion = medicionRef.current;
    medicionRef.current = undefined;
    // S5: persistir ANTES de cualquier intento de red.
    setEstado({ tipo: 'pendiente', frase: null });
    // El instante viaja para que la medición se pegue SÓLO si esta pasada
    // despacha EL toque de recién: otra alerta de la cola sale sin él.
    enviar(esMedicion(medicion) ? medicion : undefined, instante);
  }, [almacen, cancelarPrensa, enviar, sinVinculo]);

  const iniciarPresion = useCallback(() => {
    if (planRef.current.tipo === 'presionando') {
      return; // S2: la prensa ya corre; no reinicia el conteo.
    }
    const inicio = relojRef.current();
    planRef.current = { tipo: 'presionando', inicio };
    canceladoresPrensaRef.current.push(
      programarRef.current(completar, MS_PRESION_SOSTENIDA),
    );

    // HU-027 (S6): la medición corre DURANTE la prensa, no después — el
    // reloj del GPS corre en paralelo a los 3 s del toque. Si no llega,
    // el ref queda vacío y la alerta sale sin coordenadas: nunca se espera.
    // Sin vínculo no se mide: ninguna coordenada puede viajar y el GPS no
    // se gasta (decisión del dueño, explícita por la composición).
    medicionRef.current = undefined;
    if (medidor !== undefined && !sinVinculo) {
      medidor
        .medir()
        .then(medicion => {
          if (esMedicion(medicion)) {
            medicionRef.current = medicion;
          }
        })
        .catch(() => {
          // Sin medición no hay coordenadas y el SOS no espera (S6).
        });
    }

    /** S10: el texto del contador corre con el reloj inyectado. */
    const contador = (): void => {
      if (planRef.current.tipo !== 'presionando' || !vivoRef.current) {
        return;
      }
      setEstado({ tipo: 'presionando', restaMs: restaPresion(inicio, relojRef.current()) });
      canceladoresPrensaRef.current.push(programarRef.current(contador, TICK_PRESION_MS));
    };
    canceladoresPrensaRef.current.push(programarRef.current(contador, TICK_PRESION_MS));

    setEstado({ tipo: 'presionando', restaMs: MS_PRESION_SOSTENIDA });
  }, [completar, medidor, sinVinculo]);

  /**
   * S3: soltar antes de los 3 s deshace el progreso y no manda NADA — ni
   * alerta, ni error, ni texto. Es una decisión de producto: quien duda no
   * recibe un regaño.
   */
  const soltarPresion = useCallback(() => {
    if (planRef.current.tipo !== 'presionando') {
      return;
    }
    cancelarPrensa();
    planRef.current = { tipo: 'reposo' };
    setEstado({ tipo: 'reposo' });
  }, [cancelarPrensa]);

  useEffect(() => {
    vivoRef.current = true;

    const cancelarArranque = programarRef.current(() => {
      if (!vivoRef.current) {
        return;
      }
      // Decisión del dueño del producto: sin vínculo el arranque no pregunta
      // nada — la lectura y el envío no pueden salir. La cola queda intacta
      // para cuando el QR canjea y ningún reintento queda programado.
      if (sinVinculo) {
        return;
      }
      const cola = leerColaSos(almacen);
      if (cola.length > 0) {
        // S5: con cola pendiente el envío manda — es él quien confirma el
        // estado; la lectura no corre en esta sesión de arranque. Si nada
        // puede salir, la cola se dice igual (no enviada, S5).
        const haySalida = cola.some(item => esDespachable(item, relojRef.current()));
        setEstado(previo =>
          previo.tipo === 'reposo'
            ? { tipo: 'pendiente', frase: haySalida ? null : fraseDeColaSinSalida(cola, fraseNoEnviadaRef.current) }
            : previo,
        );
        enviar();
        return;
      }
      // S9: la lectura al arrancar — una alerta activa de una sesión anterior
      // se ve como activa, no como si nada hubiera pasado. La lectura no
      // dispara nada (S9): no encola, no manda, no avisa.
      sos
        .leerAlerta()
        .then(alerta => {
          if (!vivoRef.current) {
            return;
          }
          setEstado(previo =>
            previo.tipo === 'reposo' && alerta !== null ? { tipo: 'activa', alerta } : previo,
          );
        })
        .catch(() => {
          // Sin dato del servidor no se declara nada: el reposo se queda y la
          // emergencia real la dispara la prensa, no la lectura.
        });
    }, 0);

    return () => {
      vivoRef.current = false;
      cancelarArranque();
      cancelarPrensa();
    };
  }, [almacen, sos, enviar, cancelarPrensa, sinVinculo]);

  return { estado, iniciarPresion, soltarPresion };
}
