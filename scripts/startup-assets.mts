import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import { resolveMapFacilities, facilitySources } from '../src/resolveMapFacilities.ts';

export function startupAssets(root: string) {
  const read = (file: string) => JSON.parse(readFileSync(join(root, 'public/data', file), 'utf8'));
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
}
