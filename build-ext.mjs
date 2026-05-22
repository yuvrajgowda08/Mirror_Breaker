import { build } from 'vite';
import { resolve } from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import path from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function runBuild() {
  // Build content.js
  await build({
    configFile: false,
    build: {
      outDir: 'dist-ext',
      emptyOutDir: true,
      lib: { entry: resolve(__dirname, 'src-ext/content.js'), name: 'content', formats: ['iife'], fileName: () => 'content.js' }
    }
  });

  // Build background.js
  await build({
    configFile: false,
    build: {
      outDir: 'dist-ext',
      emptyOutDir: false,
      lib: { entry: resolve(__dirname, 'src-ext/background.js'), name: 'background', formats: ['iife'], fileName: () => 'background.js' }
    }
  });

  // Build analyzer.html
  await build({
    configFile: false,
    build: {
      outDir: 'dist-ext',
      emptyOutDir: false,
      rollupOptions: {
        input: { analyzer: resolve(__dirname, 'src-ext/analyzer.html') }
      }
    }
  });

  // Copy static assets
  fs.cpSync('src-ext/manifest.json', 'dist-ext/manifest.json');
  fs.cpSync('src-ext/content.css', 'dist-ext/content.css');
  fs.cpSync('src-ext/models', 'dist-ext/models', { recursive: true });
  fs.renameSync('dist-ext/src-ext/analyzer.html', 'dist-ext/analyzer.html');
  
  console.log('Build completed successfully!');
}

runBuild().catch(console.error);
