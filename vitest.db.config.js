import { defineConfig } from 'vitest/config'
export default defineConfig({
  test: {
    include: ['tests/db/**/*.test.js'],
    globalSetup: ['tests/db/global-setup.js'],
    environment: 'node',
    globals: true,
    testTimeout: 20000,
  },
})
