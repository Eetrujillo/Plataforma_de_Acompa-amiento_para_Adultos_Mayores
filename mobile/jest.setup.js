/* Setup del runner.
 *
 * Acá NO se mockea nada: el preset de jest de React Native ya resuelve sus
 * módulos nativos, y los dobles de la app (almacén, cliente HTTP) viven en
 * `src/compartido` y se inyectan por parámetro, que es lo que los hace testeables.
 *
 * Lo que había antes —un `jest.mock` de
 * `react-native/Libraries/Animated/NativeAnimatedHelper`— apuntaba a una ruta
 * que React Native 0.88 ya no trae, y con el resolver del preset esa ruta
 * desconocida hacía fallar las 8 suites al cargar (`createNoMappedModuleFoundError`)
 * con `Tests: 0`, es decir con todo el runner caído, no un test en rojo.
 */
module.exports = {};
