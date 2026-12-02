/**
 * Entry point del binario FAMILIAR/CUIDADOR.
 */
import { AppRegistry } from 'react-native';
import { name as appName } from './app.json';
import { RaizFamiliar } from './src/familiar/navegador/RaizFamiliar';

AppRegistry.registerComponent(appName, () => RaizFamiliar);
