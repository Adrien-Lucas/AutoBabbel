/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import preact from '@preact/preset-vite';

export default defineConfig({
  // Relative base so the build works from any sub-path (GitHub Pages, etc.).
  base: './',
  plugins: [
    preact(),
    {
      // The list of the build's code files: the page keeps them all on the device (see src/logic/offline.ts).
      name: 'asset-list',
      generateBundle(_, bundle) {
        const files = Object.keys(bundle).filter((file) => /\.(js|css)$/.test(file));
        this.emitFile({ type: 'asset', fileName: 'assets.json', source: JSON.stringify(files) });
      },
    },
  ],
  build: { target: 'es2022' },
  test: {
    environment: 'jsdom',
    include: ['src/**/*.test.{ts,tsx}'],
    setupFiles: ['src/test-setup.ts'],
    restoreMocks: true,
  },
});
