import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  // Node's own localStorage only warns in tests; jsdom supplies the one they use.
  test: { globals: true, execArgv: ['--no-experimental-webstorage'] },
});
