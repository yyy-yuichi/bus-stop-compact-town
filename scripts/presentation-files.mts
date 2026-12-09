import fs from 'node:fs';
import path from 'node:path';

export function presentationFiles(root: string, includeEntranceWalk: boolean): string[] {
  const files = [
    'about.html',
    'third-party-notices.txt',
    'data/review-national.geojson',
    'data/review-stops.geojson',
    'data/review-routes.json',
    'data/baked-bus-stops.geojson',
    'data/walk-unreachable.json',
    'data/shopping.geojson',
    'data/civic-facilities.geojson',
    'data/facility-current.json',
    'data/facility-audit.json',
    'data/facility-contacts.json',
    'data/facility-guidance.json',
    'data/facility-release-additions.json',
  ];
  if (includeEntranceWalk) {
    const hashes = JSON.parse(fs.readFileSync(path.join(root, 'src/data/entrance-road-hashes.json'), 'utf8'));
    for (const name of Object.keys(hashes)) {
      if (!/^\d+\.\d+_\d+\.\d+\.json$/.test(name)) throw Error(`Invalid entrance road file: ${name}`);
      files.push(`data/entrance-walk/${name}`);
    }
  }
  return files;
}
