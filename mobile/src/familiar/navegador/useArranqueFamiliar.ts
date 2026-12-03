import { useCallback, useEffect, useRef, useState } from 'react';
import { ErrorDelContrato } from '../../compartido/http/errores';
import type {
  SesionFamiliar,
  UsuarioFamiliar,
} from '../../compartido/sesion/sesionFamiliar';
import type { PuertoAutenticacion } from '../auth/datos/puertoAutenticacion';
import type { EstadoLogin } from '../auth/ui/useLoginFamiliar';
import { useLoginFamiliar } from '../auth/ui/useLoginFamiliar';
import type { EstadoRegistro } from '../auth/ui/useRegistroFamiliar';
import { useRegistroFamiliar } from '../auth/ui/useRegistroFamiliar';
import type { EstadoPendiente } from '../auth/ui/usePendienteVerificacion';
import { usePendienteVerificacion } from '../auth/ui/usePendienteVerificacion';
import type { Programador, Reloj } from '../auth/ui/useCuentaRegresiva';

/**
 * Arranque del binario FAMILIAR (T6). S2/S13: la bóveda se lee de forma
 * ASÍNCRONA una sola vez —mientras corre, este estado existe y decide—, y
 * el token se pregunta al servidor con `me`: un 401 de `sv` inválido limpia
 * la sesión y vuelve al login SIN reintentar en bucle. S5: el 201 del
 * registro navega a la pendiente. S12: la salida de la 403 aterriza ahí
 * también. Los adaptadores (MMKV, Keychain del cuidador, Axios) entran por
 * los puertos, así que en pruebas no se importa módulo nativo.
 */
export type RespuestaArranque =
  | { tipo: 'arrancando' }
  | { tipo: 'errorArranque' }
  | { tipo: 'login' }
  | { tipo: 'registro' }
  | { tipo: 'pendiente'; correo: string; enviado: boolean }
  | { tipo: 'panel'; sesion: SesionFamiliar };

export interface PuertosArranqueFamiliar {
  /** S2: lectura única del arranque, es asíncrona por el Keystore. */
  leerSesion(): Promise<SesionFamiliar | null>;
  /** S1: guardar en la bóveda del cuidador, no en la del senior. */
  guardarSesion(sesion: SesionFamiliar): Promise<void>;
  /** S2/S13: limpiar la bóveda cuando `sv` deja de ser válido. */
  borrarSesion(): Promise<void>;
  autenticacion: PuertoAutenticacion;
  reloj: Reloj;
  programador: Programador;
}

export function useArranqueFamiliar(puertos: PuertosArranqueFamiliar): {
  arranque: RespuestaArranque;
  login: {
    estado: EstadoLogin;
    restante: number | null;
    enviar(correo: string, clave: string): void;
    irACrearCuenta(): void;
    irAVerificarCorreo(): void;
  };
  registro: {
    estado: EstadoRegistro;
    enviar(nombre: string, correo: string, clave: string, acepta: boolean): void;
    /** C8: la salida del alta («Ya tengo cuenta») sin matar la app. */
    volverAlLogin(): void;
  };
  pendiente: {
    estado: EstadoPendiente;
    restante: number | null;
    pedirOtroEnlace(): void;
    entrar(): void;
    /** C8: la salida de la pendiente («Ya tengo cuenta») sin matar la app. */
    yaTengoCuenta(): void;
  };
  reintentarArranque(): void;
  /** S12: el 401 del panel cierra la sesión (bóveda incluida) y vuelve al login. */
  cerrarSesionYVolverAlLogin(): Promise<void>;
} {
  const [arranque, setArranque] = useState<RespuestaArranque>({ tipo: 'arrancando' });
  const [intentos, setIntentos] = useState(0);
  const correoPendiente = useRef('');
  const enviadoPendiente = useRef(true);

  /**
   * S2: el arranque ocurre UNA vez —o al reintentar—. Sin sesión va al
   * login; con sesión pregunta al servidor: 200 va al panel y 401 limpia
   * y va al login. Otro fracaso (red, por ejemplo) NO decide por el
   * cuidador: queda en error de arranque con salida explícita y la bóveda
   * intacta.
   */
  useEffect(() => {
    let vigente = true;
    (async () => {
      let sesion: SesionFamiliar | null;
      try {
        sesion = await puertos.leerSesion();
      } catch {
        if (vigente) {
          setArranque({ tipo: 'errorArranque' });
        }
        return;
      }
      if (!vigente) {
        return;
      }
      if (sesion === null) {
        setArranque({ tipo: 'login' });
        return;
      }
      try {
        await puertos.autenticacion.revisarSesion();
        if (vigente) {
          setArranque({ tipo: 'panel', sesion });
        }
      } catch (error) {
        if (!vigente) {
          return;
        }
        if (error instanceof ErrorDelContrato && error.estado === 401) {
          // S2/S13: `sv` inválido o token vencido → limpiar, ir al login y
          // NO reintentar; el arranque no vuelve a preguntar solo.
          // C2: la transición al login pasa SIEMPRE, en `finally`; que la
          // limpieza falle se registra, no bloquea la salida.
          try {
            await puertos.borrarSesion();
          } catch {
            console.warn('La limpieza de la sesión falló; se sale al login igual.');
          } finally {
            if (vigente) {
              setArranque({ tipo: 'login' });
            }
          }
          return;
        }
        // Un arranque que no puede mirar al servidor no borra una sesión
        // que puede ser válida: una sola salida, pedir el arranque de nuevo.
        setArranque({ tipo: 'errorArranque' });
      }
    })();
    return () => {
      vigente = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [intentos]);

  /**
   * Los ganchos de pantalla son hijos de este arranque. Al abandonar una
   * pantalla, su estado vuelve a casa para que la próxima entrada arranque
   * limpio (no a medias).
   */
  useEffect(() => {
    if (arranque.tipo !== 'login') {
      login.reiniciar();
    }
    if (arranque.tipo !== 'registro') {
      registro.reiniciar();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [arranque.tipo]);

  const login = useLoginFamiliar({
    iniciarSesion: puertos.autenticacion.iniciarSesion,
    reloj: puertos.reloj,
    programador: puertos.programador,
    alIniciarSesion: async respuesta => {
      const sesion: SesionFamiliar = { token: respuesta.token, usuario: respuesta.user };
      await puertos.guardarSesion(sesion);
      setArranque({ tipo: 'panel', sesion });
    },
  });

  const registro = useRegistroFamiliar({
    registrarme: puertos.autenticacion.registrarme,
    alRegistrarme: respuesta => {
      // S5: el 201 no emite JWT — va a la pendiente, con lo que el servidor respondió.
      correoPendiente.current = respuesta.user.email;
      enviadoPendiente.current = respuesta.verificationSent;
      setArranque({ tipo: 'pendiente', correo: respuesta.user.email, enviado: respuesta.verificationSent });
    },
  });

  const pendiente = usePendienteVerificacion({
    correo: corrientePendienteDe(arranque, correoPendiente.current),
    enviado: enviadoPendiente.current,
    reenviar: puertos.autenticacion.reenviarVerificacion,
    verificar: puertos.autenticacion.verificarCorreo,
    reloj: puertos.reloj,
    programador: puertos.programador,
    alEntrar: () => setArranque({ tipo: 'login' }),
  });

  const irACrearCuenta = useCallback(() => {
    setArranque({ tipo: 'registro' });
  }, []);

  /**
   * C8: las dos salidas secundarias —del alta y de la pendiente— aterrizan
   * en el login; el efecto de estados vuelve a casa cada pantalla remitida.
   */
  const volverAlLogin = useCallback(() => {
    setArranque({ tipo: 'login' });
  }, []);

  /**
   * S12: la única salida de la 403. El correo que sirvió es el que ya
   * escribió la persona en el login — sin sesión vigente y sin limpiar la
   * racha de intentos del servidor—.
   */
  const irAVerificarCorreo = useCallback(() => {
    if (login.estado.tipo !== 'error' || login.estado.salida !== 'verificar') {
      return;
    }
    correoPendiente.current = login.estado.correoParaVerificar ?? correoPendiente.current;
    enviadoPendiente.current = true;
    setArranque({ tipo: 'pendiente', correo: correoPendiente.current, enviado: true });
  }, [login.estado]);

  const reintentarArranque = useCallback(() => {
    setArranque({ tipo: 'arrancando' });
    setIntentos(actual => actual + 1);
  }, []);

  /**
   * S12: un 401 adentro del panel (la sesión dejó de valer) cierra la
   * sesión la bóveda entera y vuelve al login — nunca deja el panel
   * mostrando una lista vacía que parezca «no tenés adultos mayores».
   * C2: la transición ocurre SIEMPRE, en `finally`; que la limpieza falle
   * se registra, no bloquea la salida.
   */
  const cerrarSesionYVolverAlLogin = useCallback(async (): Promise<void> => {
    try {
      await puertos.borrarSesion();
    } catch {
      console.warn('La limpieza de la sesión falló al cerrar; se va al login igual.');
    } finally {
      setArranque({ tipo: 'login' });
    }
  }, [puertos]);

  return {
    arranque,
    login: {
      estado: login.estado,
      restante: login.restante,
      enviar: login.enviar,
      irACrearCuenta,
      irAVerificarCorreo,
    },
    registro: {
      estado: registro.estado,
      enviar: (nombre, correo, clave, acepta) =>
        registro.enviar({ nombre, correo, clave, acepta }),
      volverAlLogin,
    },
    pendiente: {
      estado: pendiente.estado,
      restante: pendiente.restante,
      pedirOtroEnlace: pendiente.pedirOtroEnlace,
      entrar: pendiente.entrar,
      yaTengoCuenta: volverAlLogin,
    },
    reintentarArranque,
    cerrarSesionYVolverAlLogin,
  };
}

function corrientePendienteDe(
  arranque: RespuestaArranque,
  guardado: string,
): string {
  return arranque.tipo === 'pendiente' ? arranque.correo : guardado;
}

// Tipo de apoyo para el usuario del arranque (el `me` del servidor).
export type UsuarioDelServidor = UsuarioFamiliar;
