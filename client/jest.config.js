export default {
  testEnvironment: 'jsdom',
  extensionsToTreatAsEsm: ['.jsx'],
  transform: {
    '^.+\\.jsx?$': '<rootDir>/jest-transform.cjs',
    '\\.css$': '<rootDir>/jest-style.cjs',
  },
  setupFiles: ['<rootDir>/jest-setup.cjs'],
  testMatch: ['<rootDir>/tests/**/*.test.jsx'],
};
