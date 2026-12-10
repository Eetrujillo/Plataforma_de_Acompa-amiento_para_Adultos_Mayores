/**
 * Entry point del binario ADULTO MAYOR.
 * El otro binario tiene el suyo: no comparten navegador ni pantallas (F2).
 */
import { AppRegistry } from 'react-native';
import { name as appName } from './app.json';
import { RaizAdulto } from './src/adulto/navegador/RaizAdulto';

AppRegistry.registerComponent(appName, () => RaizAdulto);
