import { defineConfig } from '@vscode/test-cli';

export default defineConfig({
  files: 'dist/test/**/*.e2e.js',
  workspaceFolder: 'test-fixtures',
  launchArgs: ['--disable-extensions'],
  mocha: { timeout: 30_000 },
});
