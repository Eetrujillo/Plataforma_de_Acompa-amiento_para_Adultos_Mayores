import type { DiaDeBitacora, PuertoBitacora } from '../../../compartido/bitacora/puertoBitacora';

/**
 * Puerto de SOLO LECTURA de la bitácora para el binario del adulto mayor
 * (P20 · T3, S7): el contrato `docs/logbook-api.md` le abre las dos rutas de
 * lectura con SU sesión (`SENIOR_SELF`), pero el `POST` de una sesión
 * `SENIOR` es `403 FORBIDDEN` — el adulto no escribe, y la UI no ofrece lo
 * que el contrato prohíbe. El puerto queda entonces SIN alta: no hay
 * `crearNota` que llamar, ni por accidente.
 *
 * Sin día: el hoy DEL PERFIL lo resuelve el servidor (RG-5) — el cliente no
 * manda `?date` ni calcula el día con el reloj del teléfono.
 */
export interface PuertoBitacoraSenior {
  leerElDia(): Promise<DiaDeBitacora>;
}

/**
 * Atado del puerto compartido con el seniorId de la sesión: el adulto lee
 * SU bitácora y nada más. Vive en `datos/` para que `ui/` hable puertos y
 * la composición (`navegador/composicion.ts`) sea el único lugar que ata
 * adaptadores.
 */
export function crearRepositorioBitacora(
  puerto: PuertoBitacora,
  seniorId: string,
): PuertoBitacoraSenior {
  return {
    leerElDia: () => puerto.listarNotas(seniorId),
  };
}
