export default {
  testEnvironment: 'jsdom',
  extensionsToTreatAsEsm: ['.jsx'],
  transform: { '^.+\\.jsx?$': '<rootDir>/jest-transform.cjs' },
  setupFiles: ['<rootDir>/jest-setup.cjs'],
  testMatch: ['<rootDir>/tests/**/*.test.jsx'],
};
