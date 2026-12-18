import links from './data/boarding-entrance-links.json' with { type: 'json' };
import type { BakedFacilityCandidate, Catchment, Coordinate } from './bakedWalking.ts';
import { entranceStudyFor, type EntranceOrigin } from './entranceRouteStudy.ts';

type Link = typeof links[number];
const reviewed = new Map<string, { link: Link; stop: Link['stops'][number] }>();
for (const link of links) for (const stop of link.stops) reviewed.set(stop.id, { link, stop });
export const hasLinkedEntrance = (road: string) => reviewed.has(road);

function equal(a: number[], b: number[]) {
  return a.length === 2 && b.length === 2 && a[0] === b[0] && a[1] === b[1];
}

/** Use only the previously reviewed, forward, road-to-door portion.
 * Each boarding point retains its own baked road cost and its own time cutoff. */
export function linkedEntranceStudy(catchment: Catchment, origin: Coordinate, candidates: BakedFacilityCandidate[], catalogStopId: string): EntranceOrigin | null {
  const entry = reviewed.get(catchment.stopId);
  if (!entry) return null;
  const { stop, link } = entry;
  if (!equal(catchment.origin, stop.origin)) return null;
  if (stop.registered || stop.rows) {
    if (!stop.registered || !stop.rows || !equal(origin, stop.registered) ||
        !stop.rows.some(row => catalogStopId === 'mlit-p11-22-35:' + row)) return null;
  } else if (catalogStopId !== stop.id || !equal(origin, stop.origin)) return null;
  const candidate = candidates.find(c => c.facility.id === link.facilityId);
  if (!candidate || !equal(candidate.roadPoint, link.roadPoint) || candidate.meters !== stop.roadMeters) return null;
  const [from, to] = link.incoming;
  const [low, high] = stop.cost;
  if (!(low < high && low < candidate.meters && candidate.meters <= high)) return null;
  if (!catchment.segments.some(({a,b,d1,d2,grade,steps}) => !steps && (
    (equal(a, from) && equal(b, to) && d1 === low && d2 === high && grade === link.gradeAlongRoad) ||
    (equal(b, from) && equal(a, to) && d2 === low && d1 === high && -grade === link.gradeAlongRoad)))) return null;

  const reference = entranceStudyFor({ stopId: link.source, origin: link.source.split('_').map(Number) as Coordinate });
  const pair = reference?.pairs.find(p => p.facilityId === link.facilityId);
  if (!pair || !equal(pair.currentRoadPoint, link.roadPoint)) return null;
  const route = pair.primary;
  if (route.provisional || route.scope !== 'entrance' || route.points.length < 2 ||
      route.startMeters !== pair.currentMeters || route.meters <= route.startMeters ||
      !equal(route.points[0], link.roadPoint) || !equal(route.points[route.points.length - 1], link.entrance)) return null;
  const startMeters = candidate.meters;
  const meters = startMeters + (route.meters - route.startMeters);
  return { origin, stopName: catchment.stopId, pairs: [{
    facilityId: link.facilityId, currentMeters: startMeters, currentRoadPoint: candidate.roadPoint,
    primary: { ...route, startMeters, meters },
  }] };
}
