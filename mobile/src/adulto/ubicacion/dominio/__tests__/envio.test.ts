import {
  DISTANCIA_MOVIMIENTO_METROS,
  INTERVALO_EN_MOVIMIENTO_MS,
  INTERVALO_QUIETO_MS,
  distanciaEnMetros,
  estaLejosDe,
  intervaloParaSiguienteEnvio,
} from '../envio';

/**
 * S5 · la cadencia adaptativa es del DOMINIO: dos constantes nombradas — veinte
 * minutos quieto, cinco en movimiento — y una función pura que elige entre las
 * dos. Ningún número suelto en un timer.
 */
describe('envio · la cadencia adaptativa del punto de seguimiento (S5)', () => {
  it('los dos intervalos son 20 minutos quieto y 5 minutos en movimiento, en un solo lugar', () => {
    expect(INTERVALO_QUIETO_MS).toBe(20 * 60 * 1000);
    expect(INTERVALO_EN_MOVIMIENTO_MS).toBe(5 * 60 * 1000);
  });

  it('el umbral de movimiento son 100 metros', () => {
    expect(DISTANCIA_MOVIMIENTO_METROS).toBe(100);
  });
});

/**
 * S5 · el filtro de movimiento vive en el DOMINIO: una función pura mide la
 * distancia entre dos coordenadas y decide cuánto esperar hasta el siguiente
 * punto.
 */
describe('envio · el umbral de movimiento y la distancia (S5)', () => {
  const BOGOTA = { lat: 4.711, lng: -74.0721 };
  const UN_KM_AL_NORTE = { lat: 4.72, lng: -74.0721 };
  const VEINTIDOS_METROS_AL_NORTE = { lat: 4.7112, lng: -74.0721 };
  const CIENTO_ONCE_METROS_AL_NORTE = { lat: 4.712, lng: -74.0721 };

  it('la distancia entre dos coordenadas conocidas usa la fórmula esférica', () => {
    // 0.009° de latitud sobre el radio terrestre de 6 371 000 m: ~1000,75 m.
    expect(distanciaEnMetros(BOGOTA, UN_KM_AL_NORTE)).toBeCloseTo(1000.75, 1);
    expect(distanciaEnMetros(BOGOTA, BOGOTA)).toBe(0);
    expect(distanciaEnMetros(UN_KM_AL_NORTE, BOGOTA)).toBeCloseTo(1000.75, 1);
  });

  it('no está lejos si se movió menos de 100 m; sí está lejos si se movió más', () => {
    expect(estaLejosDe(BOGOTA, VEINTIDOS_METROS_AL_NORTE)).toBe(false);
    expect(estaLejosDe(BOGOTA, CIENTO_ONCE_METROS_AL_NORTE)).toBe(true);
  });

  it('el borde de los 100 m no cuenta como movido: «más de 100 metros» es estricto', () => {
    const distancia = distanciaEnMetros(BOGOTA, CIENTO_ONCE_METROS_AL_NORTE);
    expect(estaLejosDe(BOGOTA, CIENTO_ONCE_METROS_AL_NORTE, distancia)).toBe(false);
    expect(estaLejosDe(BOGOTA, CIENTO_ONCE_METROS_AL_NORTE, distancia - 0.001)).toBe(true);
  });
});

/**
 * S5 · la decisión del próximo intervalo: 5 min si se movió más de 100 m desde
 * el último punto enviado, 20 min en cualquier otro caso (primer punto, quieto
 * o justo en el borde).
 */
describe('envio · intervaloParaSiguienteEnvio (S5)', () => {
  const BOGOTA = { lat: 4.711, lng: -74.0721 };
  const VEINTIDOS_METROS_AL_NORTE = { lat: 4.7112, lng: -74.0721 };
  const CIENTO_ONCE_METROS_AL_NORTE = { lat: 4.712, lng: -74.0721 };

  it('en movimiento (más de 100 m desde el último punto enviado) espera 5 minutos', () => {
    expect(intervaloParaSiguienteEnvio(BOGOTA, CIENTO_ONCE_METROS_AL_NORTE)).toBe(
      INTERVALO_EN_MOVIMIENTO_MS,
    );
  });

  it('quieto (no se movió más de 100 m) espera 20 minutos', () => {
    expect(intervaloParaSiguienteEnvio(BOGOTA, VEINTIDOS_METROS_AL_NORTE)).toBe(
      INTERVALO_QUIETO_MS,
    );
    expect(intervaloParaSiguienteEnvio(BOGOTA, BOGOTA)).toBe(INTERVALO_QUIETO_MS);
  });

  it('el primer punto — sin punto anterior — espera 20 minutos', () => {
    expect(intervaloParaSiguienteEnvio(null, CIENTO_ONCE_METROS_AL_NORTE)).toBe(
      INTERVALO_QUIETO_MS,
    );
  });

  it('la frontera exacta de 100 m cae del lado de «quieto»: 20 minutos', () => {
    const distancia = distanciaEnMetros(BOGOTA, CIENTO_ONCE_METROS_AL_NORTE);
    expect(intervaloParaSiguienteEnvio(BOGOTA, CIENTO_ONCE_METROS_AL_NORTE, distancia)).toBe(
      INTERVALO_QUIETO_MS,
    );
    expect(
      intervaloParaSiguienteEnvio(BOGOTA, CIENTO_ONCE_METROS_AL_NORTE, distancia - 0.001),
    ).toBe(INTERVALO_EN_MOVIMIENTO_MS);
  });
});
