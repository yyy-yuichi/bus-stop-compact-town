import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import { resolveMapFacilities, facilitySources } from '../src/resolveMapFacilities.ts';
import { facilitySearchIndex } from '../src/placeSearch.ts';
import { detailShardCount, facilityDetailKey, detailFileName } from '../src/facilityAssetKeys.ts';
import type { ShoppingFeature } from '../src/types.ts';

export function startupAssets(root: string) {
  const read = (file: string) => JSON.parse(readFileSync(join(root, 'public/data', file), 'utf8'));
  const facilities = resolveMapFacilities(facilitySources.map(read));
  const details = new Map<string, ShoppingFeature[]>();
  for (let i = 0; i < detailShardCount; i++) details.set(`facility-detail-${i}`, []);
  for (const facility of facilities) details.get(facilityDetailKey(String(facility.id)))!.push(facility);
  const records = {
    national: read('review-national.geojson'),
    municipal: [read('review-stops.geojson'), read('review-routes.json')],
    boarding: JSON.parse(readFileSync(join(root, 'src/data/boarding-guide-study.json'), 'utf8')),
    facilities,
    'facility-search': facilitySearchIndex(facilities),
    ...Object.fromEntries(details),
  };
  return Object.entries(records).map(([key, value]) => {
    // Keep the ordinary JSON array format, with a record boundary usable by the streaming reader.
    const json = key === 'facilities' ? '[\n' + facilities.map(facility => JSON.stringify(facility)).join(',\n') + '\n]\n' : JSON.stringify(value);
    const content = gzipSync(json, { level: 9 });
    const hash = createHash('sha256').update(content).digest('hex').slice(0, 16);
    return { key, hash, fileName: `data/initial-${key}-${hash}.json.gz`, content };
  });
}

export function startupPaths(assets: ReturnType<typeof startupAssets>) {
  const details = assets.filter(a => a.key.startsWith('facility-detail-'));
  const detailHashes = details.map(a => a.hash).join('');
  if (details.length !== detailShardCount || details.some(a => detailFileName(a.key, detailHashes) !== a.fileName)) {
    throw Error('Invalid facility detail file order or digest');
  }
  const paths = Object.fromEntries(assets.filter(a => !a.key.startsWith('facility-detail-')).map(a => [a.key, a.fileName]));
  return { ...paths, detailHashes };
}
