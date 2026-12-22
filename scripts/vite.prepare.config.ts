import { defineConfig } from 'vite';

/** Builds scripts/prepare-lesson.ts as a Node program, reusing the app's own code. */
export default defineConfig({
  publicDir: false,
  build: { ssr: 'scripts/prepare-lesson.ts', outDir: '.prepare', emptyOutDir: true },
});
