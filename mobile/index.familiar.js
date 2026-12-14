/**
 * Entry point del binario FAMILIAR/CUIDADOR.
 *
 * Modo guardia (S6): la tarea del foreground service se registra a NIVEL DE
 * MÓDULO — antes de cualquier árbol de React — para que pueda vivir sin la
 * app montada. Cuando Notifee arranca el servicio (al mostrar la
 * notificación fija de la guardia), corre esta tarea: lee la sesión de la
 * bóveda, abre el canal realtime y muestra las notificaciones que el
 * dominio decide. Con la guardia apagada, la tarea resuelve en el acto y
 * Android detiene el servicio.
 */
import { AppRegistry } from 'react-native';
import { name as appName } from './app.json';
import { RaizFamiliar } from './src/familiar/navegador/RaizFamiliar';
import { GUARDIA, leerSesion } from './src/familiar/navegador/composicion';
import { registrarTareaDeGuardia } from './src/familiar/guardia/datos/tareaGuardia';

registrarTareaDeGuardia({
  realtime: GUARDIA.realtime,
  almacen: GUARDIA.almacen,
  notificador: GUARDIA.notificador,
  // La sesión sale de la bóveda al arrancar la tarea; nunca se persiste
  // ni se copia: el handshake la vuelve a pedir en cada intento (S9, RG-3).
  asegurarSesion: leerSesion,
});

AppRegistry.registerComponent(appName, () => RaizFamiliar);
