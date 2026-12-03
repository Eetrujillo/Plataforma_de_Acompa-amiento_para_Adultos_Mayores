import { vigenciaDelQr } from '../vigencia';

/**
 * S2 (RF-7.2): la fecha mostrada sale del `expiresAt` del servidor, formateada
 * en la zona del perfil. El cliente NO calcula un vencimiento propio ni usa el
 * reloj del teléfono: el reloj no entra a esta función — sólo la ISO del
 * servidor y la zona del perfil.
 */

const EMISION = '2026-11-06T23:10:00.000Z';

describe('vigenciaDelQr (S2)', () => {
  it('convierte la ISO del servidor a la zona del perfil: Bogotá no muestra la hora UTC', () => {
    const vigencia = vigenciaDelQr(EMISION, 'America/Bogota');
    expect(vigencia).toContain('6 de noviembre de 2026');
    expect(vigencia).toContain('6:10');
    // La ISO cruda (23:10) jamás se muestra: la vigencia se lee como texto.
    expect(vigencia).not.toContain('23:10');
  });

  it('otra zona del perfil produce OTRA hora: la zona se toma del perfil, no del teléfono', () => {
    const bogota = vigenciaDelQr(EMISION, 'America/Bogota');
    const madrid = vigenciaDelQr(EMISION, 'Europe/Madrid');
    expect(madrid).toContain('7 de noviembre de 2026');
    expect(bogota).not.toEqual(madrid);
  });

  it('una ISO inválida no inventa una fecha: la vigencia queda vacía', () => {
    expect(vigenciaDelQr('no-es-fecha', 'America/Bogota')).toBe('');
  });
});
