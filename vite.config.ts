import react from '@vitejs/plugin-react';
import { loadEnv } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import { defineConfig } from 'vitest/config';
import { en } from './src/i18n/en.ts';

export default defineConfig(({ command, mode }) => {
  if (command === 'build' && !loadEnv(mode, '.').VITE_SUPABASE_URL) {
    throw new Error('VITE_SUPABASE_URL is missing. Set it in .env.local (see .env.example) before running "npm run build".');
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
          theme_color: '#111111',
          background_color: '#ffffff',
          icons: [
            { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
            { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
            { src: 'icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          ],
        },
        includeAssets: ['apple-touch-icon.png'],
      }),
    ],
    // Node's own localStorage only warns in tests; jsdom supplies the one they use.
    test: { globals: true, css: { include: /\?raw/ }, execArgv: ['--no-experimental-webstorage'] },
  };
});
