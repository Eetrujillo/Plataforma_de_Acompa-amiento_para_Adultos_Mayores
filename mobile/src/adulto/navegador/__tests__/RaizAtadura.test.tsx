/**
 * El atado del binario (mutaciones (a) y (g)). `composicion.ts` no lo
 * importaba NINGUNA suite — crea los adaptadores nativos en el arranque del
 * módulo — y así dos mutaciones sobrevivían a todo el runner:
 *
 * (a) mandar la copia de la ficha médica al almacén MMKV EN CLARO en vez de
 *     la bóveda del Keystore (S4): nada fallaba porque el cableado nunca se
 *     ejercitaba.
 * (g) retirar `[bovedaFicha]` de `cargarSesion`: la ficha quedaba huérfana
 *     tras la desvinculación y ninguna suite lo notaba.
 *
 * Acá se cargan los módulos nativos como dobles (MMKV, Keychain, Notifee) y
 * el atado REAL de `composicion.ts` se ejercita: guardar la copia de la
 * ficha va por el Keystore con SU servicio, y nunca toca MMKV; y la lectura
 * de la sesión limpia la bóveda anexa que la composición anexó.
 */

jest.mock('react-native-mmkv', () => ({
  __esModule: true,
  // Doble mínimo de MMKV: instancias separadas, datos en memoria.
  MMKV: class {
    private datos = new Map<string, string>();
    set(clave: string, valor: string): void {
      this.datos.set(clave, valor);
    }
    getString(clave: string): string | undefined {
      return this.datos.get(clave);
    }
    delete(clave: string): void {
      this.datos.delete(clave);
    }
  },
}));

jest.mock('@notifee/react-native', () => ({
  __esModule: true,
  default: {
    createChannel: jest.fn(),
    getNotificationSettings: jest.fn(),
    requestPermission: jest.fn(),
    createTriggerNotification: jest.fn(),
    cancelAllNotifications: jest.fn(),
    openAlarmPermissionSettings: jest.fn(),
  },
  AlarmType: { SET_EXACT: 2 },
  AndroidImportance: { HIGH: 4 },
  AndroidNotificationSetting: { DISABLED: 0, ENABLED: 1 },
  AuthorizationStatus: { AUTHORIZED: 1 },
  TriggerType: { TIMESTAMP: 1 },
}));

const MOCK_BODEGA_LLAVES = new Map<string, string>();

jest.mock('react-native-keychain', () => ({
  __esModule: true,
  setGenericPassword: jest.fn(
    (usuario: string, clave: string, opciones: { service: string }) => {
      MOCK_BODEGA_LLAVES.set(opciones.service, clave);
      return Promise.resolve({ service: opciones.service, username: usuario, password: clave });
    },
  ),
  getGenericPassword: jest.fn((opciones: { service: string }) =>
    Promise.resolve(
      MOCK_BODEGA_LLAVES.has(opciones.service)
        ? { service: opciones.service, username: 'x', password: MOCK_BODEGA_LLAVES.get(opciones.service) }
        : false,
    ),
  ),
  resetGenericPassword: jest.fn((opciones: { service: string }) => {
    MOCK_BODEGA_LLAVES.delete(opciones.service);
    return Promise.resolve(true);
  }),
  ACCESSIBLE: { WHEN_UNLOCKED_THIS_DEVICE_ONLY: 'WHEN_UNLOCKED_THIS_DEVICE_ONLY' },
  SECURITY_LEVEL: { SECURE_HARDWARE: 'SECURE_HARDWARE' },
}));

/** El módulo se importa DINÁMICO en RequireActual: los mocks ya están puestos. */
import { CLAVES } from '../../../compartido/almacen/almacen';
import { fijarSesion } from '../../../compartido/sesion/sesion';
import { COPIA_FICHA, bovedaFicha, cargarSesion, almacen, secretos, limpiarVinculoMuerto } from '../composicion';
import { SERVICIO_FICHA_MEDICA } from '../../../compartido/sesion/adaptadorKeychain';

describe('composicion · el atado del binario (mutaciones (a) y (g))', () => {
  const FICHA = {
    bloodType: 'O+',
    allergies: ['penicilina'],
    conditions: [],
    medications: [],
    emergencyContact: { fullName: 'Ana Pérez', phone: '+573001234567' },
  };

  it('(a) la copia de la ficha va a la bóveda del Keystore con SU servicio, NUNCA a MMKV (S4)', async () => {
    expect(MOCK_BODEGA_LLAVES.size).toBe(0);
    await COPIA_FICHA.guardar(FICHA);

    // La bóveda del Keystore recibió la ficha, bajo el SERVICIO propio del
    // dato de salud — `acompanamiento.ficha-medica`, nunca el del token y
    // nunca una llave de MMKV en claro. Si la mutación (a) cambia el
    // cableado (p. ej. `crearCopiaFichaMedica(crearAlmacen())`), esta
    // aserción pinta roja.
    expect([...MOCK_BODEGA_LLAVES.keys()]).toEqual([SERVICIO_FICHA_MEDICA]);
    expect(MOCK_BODEGA_LLAVES.get(SERVICIO_FICHA_MEDICA)).toBe(JSON.stringify(FICHA));
    // Y lo que se lee de vuelta es EXACTAMENTE la ficha.
    expect(await COPIA_FICHA.leer()).toEqual(FICHA);
  });

  it('(g) cargarSesion limpia la bóveda de la ficha JUNTO con la sesión (S4)', async () => {
    // Con ficha guardada y SIN par de sesión válido, la lectura limpia TODO
    // el vínculo: sesión y bóveda anexa en el mismo tirón (S4). Si la
    // mutación (g)`cargaSesion` retira `[bovedaFicha]`, la ficha queda
    // huérfana y ESTA aserción pinta roja.
    await bovedaFicha.guardar(JSON.stringify(FICHA));
    expect(MOCK_BODEGA_LLAVES.get('acompanamiento.ficha-medica')).not.toBeUndefined();

    await cargarSesion(); // sin metadato → no hay sesión → limpia anexas
    expect(MOCK_BODEGA_LLAVES.size).toBe(0);
  });
});

describe('composicion · P16 · la limpieza del vínculo muerto (RF-16.1)', () => {
  const FICHA_GUARDADA = {
    bloodType: 'O+',
    allergies: ['penicilina'],
    conditions: ['hipertensión'],
    medications: ['losartán'],
    emergencyContact: { fullName: 'Ana Pérez', phone: '+573001234567' },
  };

  it('limpiarVinculoMuerto retira el par entero: token, metadato y ficha (S4)', async () => {
    await fijarSesion(almacen, secretos, {
      token: 'jwt-del-adulto',
      seniorId: '507f1f77bcf86cd799439011',
      timezone: 'America/Bogota',
    });
    await bovedaFicha.guardar(JSON.stringify(FICHA_GUARDADA));
    expect(MOCK_BODEGA_LLAVES.size).toBe(2);

    await limpiarVinculoMuerto();

    /** El par de sesión y la copia de la ficha mueren juntos: sin token no
      * queda metadato que mienta, ni ficha de salud huérfana. Si la mutación
      * desconecta la bóveda anexa de la limpieza, ESTA aserción pinta roja. */
    expect(MOCK_BODEGA_LLAVES.size).toBe(0);
    expect(almacen.leer(CLAVES.sesionSenior)).toBeNull();
    expect(await bovedaFicha.leer()).toBeNull();
  });

  it('una limpieza que rechaza no bloquea la transición del navegador (C2 del familiar)', async () => {
    await fijarSesion(almacen, secretos, {
      token: 'jwt-del-adulto',
      seniorId: '507f1f77bcf86cd799439011',
      timezone: 'America/Bogota',
    });
    const resetGenericPassword = jest.requireMock('react-native-keychain')
      .resetGenericPassword as jest.Mock;
    resetGenericPassword.mockRejectedValueOnce(new Error('Keychain negado'));

    /** El fallo del Keystore SUBE (el navegador lo registra y sigue); la
      * función no se traga un error prohibido ni se cuelga: la promesa
      * rechaza y las siguiente intenta de nuevo en la próxima revocación. */
    await expect(limpiarVinculoMuerto()).rejects.toThrow('Keychain negado');

    await limpiarVinculoMuerto();
    expect(MOCK_BODEGA_LLAVES.size).toBe(0);
  });
});
