export default {
  testEnvironment: 'node',
  roots: ['<rootDir>/src'],
  testRegex: '.*\\.spec\\.ts$',
  transform: {
    '^.+\\.ts$': [
      'ts-jest',
      {
        tsconfig: {
          module: 'commonjs',
          moduleResolution: 'node10',
          ignoreDeprecations: '6.0',
          esModuleInterop: true,
          strict: true,
          target: 'ES2022',
          types: ['jest', 'node'],
        },
        diagnostics: { ignoreCodes: [151002] },
      },
    ],
  },
};
