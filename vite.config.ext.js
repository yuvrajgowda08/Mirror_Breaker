import { defineConfig } from 'vite';
import { resolve } from 'path';

const sharedConfig = {
  emptyOutDir: false,
};

export default [
  defineConfig({
    build: {
      ...sharedConfig,
      outDir: 'dist-ext',
      emptyOutDir: true, // only empty on the first build
      lib: { entry: resolve(__dirname, 'src-ext/content.js'), name: 'content', formats: ['iife'], fileName: () => 'content.js' }
    }
  }),
  defineConfig({
    build: {
      ...sharedConfig,
      outDir: 'dist-ext',
      lib: { entry: resolve(__dirname, 'src-ext/background.js'), name: 'background', formats: ['iife'], fileName: () => 'background.js' }
    }
  }),
  defineConfig({
    build: {
      ...sharedConfig,
      outDir: 'dist-ext',
      rollupOptions: {
        input: { analyzer: resolve(__dirname, 'src-ext/analyzer.html') }
      }
    }
  })
];
