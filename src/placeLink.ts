export type WalkingConditions = { minutes: 5 | 10; speed: 3 | 4 };
export type BakedWalkingMinutes = 5 | 10 | 15;
export const DEFAULT_BAKED_MINUTES: BakedWalkingMinutes = 15;
export const DEFAULT_WALKING_CONDITIONS: WalkingConditions = { minutes: 10, speed: 4 };
export type SharedPlace =
  | { kind: 'facility'; id: string }
  | { kind: 'national'; id: string; minutes?: BakedWalkingMinutes }
  | { kind: 'municipal'; id: string; minutes?: BakedWalkingMinutes }
  | { kind: 'boarding'; id: string; minutes?: BakedWalkingMinutes }
  | { kind: 'pilot'; id: string; walking?: WalkingConditions };

export function readPlaceLink(hash: string): SharedPlace | null {
  if (hash.length > 512) return null;
  const params = new URLSearchParams(hash.replace(/^#/, ''));
  if (params.getAll('kind').length !== 1 || params.getAll('id').length !== 1) return null;
  const kind = params.get('kind');
  const id = params.get('id') || '';
  if (kind === 'boarding' && /^review:(ube-chuo|ube-shinkawa|tokuyama)-\d+$/.test(id)) {
    return params.has('minutes') || params.has('speed') ? null : { kind, id };
  }
  const privateHallStop = import.meta.env?.VITE_PREFECTURE_HALLS === '1' && /^(?:hall-iwakuni:677_0[12]|hall-ube:468[89]|hall-yamaguchi:B-bocho|hall-nagato:325[45]|hall-onoda:S2_0[12]|hall-hikari:14_04|hall-shunan:[2-5]|hall-yamaguchi:A-jr|hall-nagato:(?:sanden|blue)-(?:north|south)|hall-mine:(?:station-(?:sanden|blue)|blue-(?:east|west))|hall-onoda:sanden-(?:east|west))$/.test(id);
  if (kind === 'boarding' && privateHallStop && params.getAll('minutes').length === 1
      && params.get('minutes') === '15' && !params.has('speed')) return { kind, id, minutes: 15 };
  if ((kind === 'boarding' && /^(node\/\d+|walk-adopted:\d+\.\d+_\d+\.\d+:\d+|taka-\d+|busit:\d+|sentetsu:[A-Za-z0-9_-]{1,100}|bocho:\d{8}-\d{12}|jr-chugoku:\d+ \d+|ube-official-map:[A-Za-z0-9_-]+:\d+)$/.test(id)) ||
      (kind === 'municipal' && /^(hikari|iwakuni|waki):[a-zA-Z0-9_.-]{1,100}$/.test(id)) ||
      (kind === 'national' && /^mlit-p11-22-35:\d+$/.test(id))) {
    if (!params.has('minutes') && !params.has('speed')) return { kind, id };
    if (params.has('speed') || params.getAll('minutes').length !== 1) return null;
    const minutes = params.get('minutes');
    if (minutes !== '5' && minutes !== '10' && minutes !== '15') return null;
    return { kind, id, minutes: Number(minutes) as BakedWalkingMinutes };
  }
  if (import.meta.env?.VITE_PRESENTATION_RELEASE !== '1' && kind === 'pilot' && /^(node|way|relation)\/\d+$/.test(id)) {
    if (!params.has('minutes') && !params.has('speed')) return { kind, id };
    if (params.getAll('minutes').length !== 1 || params.getAll('speed').length !== 1) return null;
    const minutes = params.get('minutes');
    const speed = params.get('speed');
    if ((minutes !== '5' && minutes !== '10') || (speed !== '3' && speed !== '4')) return null;
    return { kind, id, walking: { minutes: minutes === '5' ? 5 : 10, speed: speed === '3' ? 3 : 4 } };
  }
  if (kind === 'facility' && /^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,119}$/.test(id)) return { kind, id };
  return null;
}

export function placeLink(pageUrl: string, place: SharedPlace): string {
  const url = new URL(pageUrl);
  url.search = '';
  const params = new URLSearchParams({ kind: place.kind, id: place.id });
  if (place.kind === 'pilot' && place.walking) {
    params.set('minutes', String(place.walking.minutes));
    params.set('speed', String(place.walking.speed));
  }
  if ((place.kind === 'national' || place.kind === 'municipal' || place.kind === 'boarding') && place.minutes) params.set('minutes', String(place.minutes));
  url.hash = params.toString();
  return url.href;
}
