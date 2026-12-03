import { renderHook } from '@testing-library/react-native';
import { useCuentaRegresiva } from '../useCuentaRegresiva';

/**
 * S8: el tic sólo dibuja. G3: la cuenta regresiva queda INERTA tras
 * desmontar — ningún vencimiento programado sobrevive al desmonte. La
 * mutación «borrar el cleanup del efecto» queda roja acá: si el efecto no
 * devuelve su cancelación, algún pacto sigue vivo y aserción entra.
 */
describe('useCuentaRegresiva · el desmonte deja la cuenta inerte (G3)', () => {
  it('al desmontar, ningún vencimiento programado sigue vivo', () => {
    const pactos: Array<{ cancelado(): boolean }> = [];
    const reloj = { ahora: () => 0 };
    const programador = {
      programar(_ms: number, _alVencer: () => void): () => void {
        let vivo = true;
        const cancelar = (): void => {
          vivo = false;
        };
        pactos.push({ cancelado: () => !vivo });
        return cancelar;
      },
    };

    const { result, unmount } = renderHook(() =>
      useCuentaRegresiva(30, reloj, programador),
    );

    expect(result.current).toBe(30);
    expect(pactos.length).toBeGreaterThan(0);

    unmount();

    for (const pacto of pactos) {
      expect(pacto.cancelado()).toBe(true);
    }
  });

  it('reprogramar el tic también queda cancelado al desmontar (G3)', () => {
    let ahora = 10_000;
    const pactos: Array<{ cancelado(): boolean }> = [];
    const reloj = { ahora: () => ahora };
    const programador = {
      programar(_ms: number, _alVencer: () => void): () => void {
        let vivo = true;
        const cancelar = (): void => {
          vivo = false;
        };
        pactos.push({ cancelado: () => !vivo });
        return cancelar;
      },
    };

    const { unmount } = renderHook(() =>
      useCuentaRegresiva(30, reloj, programador),
    );
    ahora += 1_000; // el tic real dispararía un nuevo `programar`

    unmount();

    for (const pacto of pactos) {
      expect(pacto.cancelado()).toBe(true);
    }
  });
});
