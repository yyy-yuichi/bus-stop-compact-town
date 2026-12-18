import type { BusFeature } from './types';

// P11-22 stores several services as a comma-separated string in a single row.
// Only this route moved to the town service. Other routes may still use the stop.
const formerRoute = '道の駅阿武町〜河内〜福賀小前・宇生賀';

export function fukugaService(stop: BusFeature): 'only' | 'shared' | undefined {
  const p = stop.properties;
  if (p.source_kind !== 'national' || p.source_year !== 2022 || !p.operator?.startsWith('防長交通')) return;
  if (!p.routes?.some(line => line.includes(formerRoute))) return;
  const routes = p.routes.flatMap(line => line.split(','));
  if (!routes.includes(formerRoute)) return;
  return routes.every(route => route === formerRoute) ? 'only' : 'shared';
}
