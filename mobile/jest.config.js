module.exports = {
  preset: '@react-native/jest-preset',
  setupFiles: ['<rootDir>/jest.setup.js'],
  testPathIgnorePatterns: [
    '/node_modules/',
    '/android/',
    // los dobles y fábricas no son suites: los importan las suites.
    '/__tests__/soporte\\.ts$',
    '/__tests__/fabricas\\.ts$',
  ],
  /**
   * F1b: los paquetes de navegación y sus pares NATIVOS del RN se distribuyen
   * en ESM/Flow y el preset de React Native NO los transpila (el patrón por
   * defecto ignora todo `node_modules` salvo `react-native` y
   * `@react-native/-community`). Las suites de navegación los reemplazaban
   * por marquesinas, y así un `RaizAdulto` mal armado sobrevivía: las pilas
   * reales nunca se montaban. Con este patrón, la suite REAL de navegación
   * los transpila y monta el navegador de verdad; el error del runner va
   * nombrando los módulos que faltan, y la lista creció con lo que pidió.
   * Si falta UN paquete más, el mensaje de Jest lo dice textualmente.
   */
  transformIgnorePatterns: [
    'node_modules/(?!((jest-)?react-native|@react-native(-community)?|@react-navigation|react-native-screens|react-native-safe-area-context|react-native-gesture-handler|@react-native/js-polyfills)/)',
  ],
  collectCoverageFrom: ['src/**/*.{ts,tsx}'],
};
