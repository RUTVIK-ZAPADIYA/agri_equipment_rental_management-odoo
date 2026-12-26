export default {
  testEnvironment: 'jsdom',
  extensionsToTreatAsEsm: ['.jsx'],
  transform: { '^.+\\.jsx?$': '<rootDir>/jest-transform.cjs' },
  testMatch: ['<rootDir>/tests/**/*.test.jsx'],
};
