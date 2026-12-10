import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import { createServer } from 'vite';

export async function startupAssets(root: string) {
  const read = (file: string) => JSON.parse(readFileSync(join(root, 'public/data', file), 'utf8'));
  const server = await createServer({ root, configFile: false, publicDir: false,
    optimizeDeps: { noDiscovery: true },
    server: { middlewareMode: true, watch: null, ws: false }, appType: 'custom' });
  try {
    const { resolveMapFacilities, facilitySources } = await server.ssrLoadModule('/src/resolveMapFacilities.ts');
    const records = {
      national: read('review-national.geojson'),
      municipal: [read('review-stops.geojson'), read('review-routes.json')],
      boarding: JSON.parse(readFileSync(join(root, 'src/data/boarding-guide-study.json'), 'utf8')),
      facilities: resolveMapFacilities(facilitySources.map(read)),
    };
    return Object.entries(records).map(([key, value]) => {
      const content = gzipSync(JSON.stringify(value), { level: 9 });
      const hash = createHash('sha256').update(content).digest('hex').slice(0, 16);
      return { key, fileName: `data/initial-${key}-${hash}.json.gz`, content };
    });
  } finally {
    await server.close();
  }
}
