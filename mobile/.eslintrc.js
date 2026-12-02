module.exports = {
  root: true,
  extends: '@react-native',
  overrides: [
    {
      // F2: una sola base de código, dos binarios que no comparten UI.
      files: ['src/adulto/**/*.{ts,tsx}'],
      rules: {
        'no-restricted-imports': [
          'error',
          {
            patterns: [
              {
                group: ['**/familiar/**'],
                message:
                  'El binario del adulto mayor no importa nada del familiar (F2, SN-5). Lo compartido vive en src/compartido y es lógica, no UI.',
              },
            ],
          },
        ],
      },
    },
  ],
};
