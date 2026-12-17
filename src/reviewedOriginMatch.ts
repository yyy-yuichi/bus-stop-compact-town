import type { BusFeature } from './types';

import { linkedPositions } from './linkedPositions.ts';

// Only pair a pre-existing, reviewed boarding walk with its own national
// coordinate key AND name. Coincident stops can belong to different services.
export function reviewedOrigins(stops: BusFeature[], key: string, name: string, nationalId = '') {
  const pair = linkedPositions[nationalId];
  if (pair && pair[0] === key) return stops.filter(s => {
    const g = s.properties.boarding_guide;
    return pair.slice(1).includes(String(s.id)) && (g?.stop_name || s.properties.name) === name &&
      !!g && !g.review && !g.assignment_hold && !!g.summary.trim() && !!s.properties.boarding_walk?.url;
  });
  // group_id can describe a transfer hub. The immutable ID records the source road key.
  const group = 'walk-adopted:' + key;
  return stops.filter(s => {
    if (s.properties.source_kind !== 'boarding-study' || !String(s.id).startsWith(group + ':')) return false;
    const g = s.properties.boarding_guide;
    return g?.evidence === 'reviewed-walk-origin' && g.stop_name === name &&
      !g.review && !g.assignment_hold && !!g.summary.trim() && !!s.properties.boarding_walk?.url;
  });
}
