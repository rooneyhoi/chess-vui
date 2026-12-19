import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { VitePWA } from 'vite-plugin-pwa';
import { defineConfig } from 'vitest/config';

/** Short hash of the commit being built, shown on the About page so the source can be matched exactly. */
function commitHash(): string {
  try {
    return execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] })
      .toString()
      .trim();
  } catch {
    return 'dev';
  }
}

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as {
  version: string;
};

export default defineConfig(({ command }) => ({
  worker: { format: 'es' },
  build: { target: 'es2022' },
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
    __COMMIT__: JSON.stringify(commitHash()),
  },
  plugins:
    command === 'build'
      ? [
          VitePWA({
            registerType: 'autoUpdate',
            includeAssets: ['favicon.svg'],
            manifest: {
              name: 'Chess Vui',
              short_name: 'Chess Vui',
              description: 'Learn chess: play the engine, every move graded and explained.',
              theme_color: '#262421',
              background_color: '#262421',
              display: 'standalone',
              start_url: '/',
              scope: '/',
              icons: [
                { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
                { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
                {
                  src: 'icon-maskable-512.png',
                  sizes: '512x512',
                  type: 'image/png',
                  purpose: 'maskable',
                },
              ],
            },
            workbox: {
              // The engine (WebAssembly, about 2 MB) must be cached for offline play.
              globPatterns: ['**/*.{js,css,html,svg,png,wasm,webmanifest}'],
              maximumFileSizeToCacheInBytes: 8 * 1024 * 1024,
              navigateFallback: 'index.html',
            },
          }),
        ]
      : [],
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
  },
}));
