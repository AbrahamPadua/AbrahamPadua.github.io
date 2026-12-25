import { defineConfig } from 'astro/config';
import preload from './scripts/preload.mjs';

export default defineConfig({
  output: 'static',
  trailingSlash: 'always',
  // The library had a page of its own for a day.
  redirects: { '/library/': '/#library' },
  site: process.env.SITE_URL || undefined,
  devToolbar: { enabled: false },
  // All the styles are 25 KB. In the page they cost no extra round trip before
  // the first paint, and the fonts are found at once.
  build: { inlineStylesheets: 'always' },
  integrations: [preload()],
  vite: {
    build: {
      rollupOptions: {
        output: {
          // These chunks are reachable only through the optional 3D import.
          manualChunks(id) {
            const module = id.replaceAll('\\', '/');
            if (module.includes('/node_modules/gsap/')) return 'motion';
            if (module.endsWith('/three/build/three.core.js')) return 'three-core';
            if (module.includes('/node_modules/three/')) return 'three-renderer';
          },
        },
      },
    },
  },
});
