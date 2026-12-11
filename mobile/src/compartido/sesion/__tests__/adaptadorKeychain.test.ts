/**
 * G4 / S1: una bóveda por binario. La fábrica `crearBovedaFamiliar` guarda el
 * JWT del cuidador bajo SU servicio (`acompanamiento.sesion-senior` es del
 * adulto mayor): la mutación «usar el servicio del senior» queda roja acá.
 *
 * El módulo nativo (`react-native-keychain`) se reemplaza con un doble que
 * guarda por servicio, así el runner puede comprobar bajo qué llave se
 * escribe — el adaptador real queda pendiente de hardware (deuda declarada
 * en `adaptadorKeychain.ts`).
 */
jest.mock('react-native-keychain', () => {
  const bodega = new Map<string, string>();
  return {
    __esModule: true,
    ACCESSIBLE: { WHEN_UNLOCKED_THIS_DEVICE_ONLY: 'WHEN_UNLOCKED_THIS_DEVICE_ONLY' },
    SECURITY_LEVEL: { SECURE_HARDWARE: 'SECURE_HARDWARE' },
    setGenericPassword: jest.fn(
      async (usuario: string, token: string, opciones: { service: string }) => {
        bodega.set(opciones.service, token);
        return { service: opciones.service, username: usuario, password: token };
      },
    ),
    getGenericPassword: jest.fn(async (opciones: { service: string }) => {
      const token = bodega.get(opciones.service);
      return token === undefined
        ? false
        : { service: opciones.service, username: 'familiar', password: token };
    }),
    resetGenericPassword: jest.fn(async (opciones: { service: string }) =>
      bodega.delete(opciones.service),
    ),
  };
});

import {
  setGenericPassword,
} from 'react-native-keychain';
import {
  SERVICIO_SESION_FAMILIAR,
  SERVICIO_SESION_SENIOR,
  crearBovedaFamiliar,
  crearBovedaKeychain,
} from '../adaptadorKeychain';

const llaves = setGenericPassword as jest.Mock;

describe('adaptadorKeychain · una bóveda por binario (G4, S1)', () => {
  it('la bóveda del CUIDADOR guarda bajo SU servicio, no bajo el del senior', async () => {
    llaves.mockClear();
    await crearBovedaFamiliar().guardar('jwt-del-cuidador');

    expect(llaves).toHaveBeenCalledTimes(1);
    expect(llaves).toHaveBeenCalledWith(
      'familiar',
      'jwt-del-cuidador',
      expect.objectContaining({ service: SERVICIO_SESION_FAMILIAR }),
    );
    // La llave `sesion-senior` del adulto mayor nunca se toca.
    expect(llaves).not.toHaveBeenCalledWith(
      expect.anything(),
      expect.anything(),
      expect.objectContaining({ service: SERVICIO_SESION_SENIOR }),
    );
  });

  it('el token del cuidador no aparece bajo la llave del adulto mayor', async () => {
    llaves.mockClear();
    await crearBovedaFamiliar().guardar('jwt-del-cuidador');

    const bodegaSenior = await crearBovedaKeychain().leer();
    expect(bodegaSenior).toBeNull();
  });

  it('la bóveda del ADULTO MAYOR sigue bajo su propio servicio', async () => {
    llaves.mockClear();
    await crearBovedaKeychain().guardar('jwt-senior');

    expect(llaves).toHaveBeenCalledWith(
      'senior',
      'jwt-senior',
      expect.objectContaining({ service: SERVICIO_SESION_SENIOR }),
    );
  });
});
