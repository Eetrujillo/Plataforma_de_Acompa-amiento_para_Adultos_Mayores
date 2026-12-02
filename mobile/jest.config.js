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
  collectCoverageFrom: ['src/**/*.{ts,tsx}'],
};
