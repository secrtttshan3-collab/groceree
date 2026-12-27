import react from '@vitejs/plugin-react';
import { loadEnv } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import { configDefaults, defineConfig } from 'vitest/config';
import { CONTACT } from './src/config.ts';
import { en } from './src/i18n/en.ts';

export default defineConfig(({ command, mode }) => {
  if (command === 'build' && !loadEnv(mode, '.').VITE_SUPABASE_URL) {
    throw new Error('VITE_SUPABASE_URL is missing. Set it in .env.local (see .env.example) before running "npm run build".');
  }
  if (command === 'build' && CONTACT.includes('CHANGE-ME')) {
    throw new Error('CONTACT in src/config.ts is not filled in. The privacy notice and "Email us what went wrong" show it, so set your email address there before running "npm run build".');
  }
  return {
    plugins: [
      react(),
      // Only the built files are saved for offline use. No runtime caching: map tiles and
      // Supabase replies must always go to the network.
      VitePWA({
        manifest: {
          name: en.appName,
          short_name: en.appName,
          description: `${en.pitch} ${en.pitchMore}`,
          theme_color: '#4a1942',
          background_color: '#4a1942',
          icons: [
            { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
            { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
            { src: 'icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          ],
        },
        includeAssets: ['apple-touch-icon.png'],
        workbox: { globPatterns: ['**/*.{js,css,html,woff2}'] }, // the usual ones, and the fonts
      }),
    ],
    // Node's own localStorage only warns in tests; jsdom supplies the one they use.
    // .claude/worktrees holds other copies of this project, each with its own tests.
    // 20 s, not 5: short of memory, this computer runs the tests about five times slower.
    test: { globals: true, testTimeout: 20_000, exclude: [...configDefaults.exclude, '.claude/**'], css: { include: /\?raw/ }, execArgv: ['--no-experimental-webstorage'] },
  };
});
