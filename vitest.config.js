import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    include: ['tests/**/*.test.js'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json', 'html'],
      reportsDirectory: './coverage',
      thresholds: {
        global: {
          lines: 80,
          statements: 80,
          branches: 80,
          functions: 80
        }
      },
      exclude: [
        'node_modules/**',
        'tests/**',
        '**/*.config.js',
        '**/dashboard/public/**',
        '**/vendor/**'
      ]
    },
    setupFiles: [],
    testTimeout: 30000,
    hookTimeout: 10000
  }
});
