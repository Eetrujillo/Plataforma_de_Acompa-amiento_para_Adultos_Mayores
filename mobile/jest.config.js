module.exports = {
  preset: '@react-native/jest-preset',
  setupFiles: ['<rootDir>/jest.setup.js'],
  /**
   * T3: `react-native-maps` es NATIVO — al importarlo el módulo real exige
   * el TurboModule `RNMapsAirModule`, que no existe sin el binario de
   * Android —, y el centro de alertas lo importa desde su pantalla. El
   * doble anfitrión global vive en
   * `src/familiar/sos/ui/__tests__/dobleDelMapa.tsx`: una sola pieza que
   * este mapeo pone en el lugar del paquete para TODAS las suites (el
   * `tsc` sigue viendo los tipos reales del paquete: el doble corre sólo
   * en Jest). Sin él, las suites del navegador que cargan la composición
   * real revientan al cargar el módulo, antes de renderizar nada.
   */
  moduleNameMapper: {
    'react-native-maps': '<rootDir>/src/familiar/sos/ui/__tests__/dobleDelMapa.tsx',
  },
  testPathIgnorePatterns: [
    '/node_modules/',
    '/android/',
    // los dobles y fábricas no son suites: los importan las suites.
    '/__tests__/soporte\\.ts$',
    '/__tests__/fabricas\\.ts$',
    '/__tests__/dobleDelMapa\\.tsx$',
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
