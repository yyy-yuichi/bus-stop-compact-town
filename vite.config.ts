import { defineConfig } from 'vite';
import type { UserConfig } from 'vite';
import tailwindcss from '@tailwindcss/vite';
import fs from 'node:fs';
import path from 'node:path';
import { presentationFiles } from './scripts/presentation-files.mts';
import { startupAssets } from './scripts/startup-assets.mts';

const presentation = process.env.VITE_PRESENTATION_RELEASE === '1';

function copyPresentationFiles() {
  let root: string;
  let output: string;
  return {
    name: 'copy-presentation-files',
    apply: 'build' as const,
    configResolved(config: { root: string; build: { outDir: string } }) {
      root = config.root;
      output = path.resolve(root, config.build.outDir);
    },
    writeBundle() {
      for (const file of presentationFiles(root, process.env.VITE_ENTRANCE_STUDY === '1')) {
        const target = path.join(output, file);
        fs.mkdirSync(path.dirname(target), { recursive: true });
        fs.copyFileSync(path.join(root, 'public', file), target);
      }
    },
  };
}

function keepConfirmationInStudy() {
  let output: string;
  return {
    name: 'keep-confirmation-in-study',
    apply: 'build' as const,
    configResolved(config: { root: string; build: { outDir: string } }) {
      output = path.resolve(config.root, config.build.outDir);
    },
    closeBundle() {
      if (process.env.VITE_CONFIRMATION_DOCUMENT !== '1') {
        fs.rmSync(path.join(output, 'boarding-location-confirmation.pdf'), { force: true });
      }
    },
  };
}

// This app has no client-side routes. Relative assets also support a subdirectory.
export default defineConfig(async ({ command }): Promise<UserConfig> => {
  const assets = presentation && command === 'build' ? await startupAssets(process.cwd()) : [];
  return {
    base: './',
    publicDir: presentation ? false : 'public',
    define: { __STARTUP_DATA__: JSON.stringify(assets.length ? Object.fromEntries(assets.map(asset => [asset.key, asset.fileName])) : null) },
    plugins: [tailwindcss(), presentation ? copyPresentationFiles() : keepConfirmationInStudy(), {
      name: 'emit-startup-data',
      generateBundle() {
        for (const asset of assets) this.emitFile({ type: 'asset', fileName: asset.fileName, source: asset.content });
      },
    }],
    build: { rollupOptions: { input: presentation ? ['index.html'] : ['index.html', 'review.html', 'route-living.html'] } },
  };
});
