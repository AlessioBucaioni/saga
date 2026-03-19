import { defineConfig } from '@vscode/test-cli';

export default defineConfig({
  files: 'out/test/**/*.test.js',
  version: 'stable',
  workspaceFolder: './',
  mocha: {
    ui: 'tdd',
    timeout: 20000,
  },
  coverage: {
    includeAll: true,
    include: [
      'out/PresentationLayer/**',
      'out/BusinessLogicLayer/**',
      'out/CoreOrchestrationLayer/**',
      'out/AdapterLayer/**',
    ],
    exclude: ['out/test/**'],
    reporter: ['text', 'html', 'lcov'],
  },
});
