import type { BusFeature } from './types';
import { fukugaService } from './fukugaService.ts';

export type StopChoiceKind = 'overlap' | 'related';

export interface StopChoiceSession {
  ids: string[];
  kind: StopChoiceKind;
  listOpen: boolean;
  available: boolean | null;
}

export type StopChoiceAction =
  | { type: 'close' }
  | { type: 'open'; ids: string[]; kind: StopChoiceKind; list?: boolean }
  | { type: 'selection'; id: string }
  | { type: 'list'; open: boolean }
  | { type: 'layout'; available: boolean };

export const stopId = (stop: BusFeature) => String(stop.id ?? stop.properties['@id'] ?? '');
export const stopName = (stop: BusFeature) => stop.properties.boarding_guide?.stop_name
  || stop.properties['name:ja'] || stop.properties.name || '名称未登録';

/** Related choices come only from a reviewed group ID, never from proximity. */
export function relatedStops(stop: BusFeature, stops: BusFeature[]): BusFeature[] {
  const group = stop.properties.boarding_guide?.group_id;
  return group ? stops.filter(other => other.properties.boarding_guide?.group_id === group) : [];
}

/** Screen overlap is not evidence that two records share one physical origin. */
export function coincidentStops(stop: BusFeature, stops: BusFeature[]): BusFeature[] {
  const [longitude, latitude] = stop.geometry.coordinates;
  return stops.filter(other => other.geometry.coordinates[0] === longitude
    && other.geometry.coordinates[1] === latitude);
}

/** Group only records whose source coordinates are exactly equal. */
export function groupStopsByExactCoordinate(stops: BusFeature[]): BusFeature[][] {
  const groups = new Map<string, BusFeature[]>();
  for (const stop of stops) {
    const key = `${stop.geometry.coordinates[0]}:${stop.geometry.coordinates[1]}`;
    const group = groups.get(key);
    if (group) group.push(stop);
    else groups.set(key, [stop]);
  }
  return [...groups.values()];
}

export function choiceText(stop: BusFeature) {
  const guide = stop.properties.boarding_guide;
  const source = guide?.evidence === 'reviewed-walk-origin' ? '降りて歩き始める位置'
    : stop.properties.source_kind === 'national' ? '国の資料にあるバス停の位置'
    : stop.properties.source_kind === 'municipal' ? `${stop.properties.city || '自治体'}の資料にあるバス停の位置`
    : /^(node|way|relation)\//.test(stopId(stop)) ? 'OpenStreetMapに載っている位置' : '資料にあるバス停の位置';
  const notes: string[] = [];
  if (guide?.assignment_hold) notes.push('番号対応未確認');
  if (guide?.review) notes.push('位置候補');
  if (guide?.roadside_review?.status === 'hold') notes.push('乗り場位置：一部保留');
  else if (guide?.roadside_review?.status === 'confirmed') notes.push('乗り場位置：机上照合済み');
  if (guide?.role === 'alighting') notes.push('降車専用');
  if (stop.properties.source_kind === 'national') notes.push('実際に降りる場所とずれることがあります');
  const direction = guide?.summary || '方面未確認';
  const bracket = direction.indexOf('（');
  const headline = bracket > 0 && direction.slice(0, bracket).includes('方面')
    ? direction.slice(0, bracket) : direction;
  const operator = fukugaService(stop)
    ? `2022年度の運行者欄 ${stop.properties.operator} · 福賀方面は町の「ふくすけ定期便」を確認`
    : stop.properties.operator?.match(/[市町]$/) ? `運行者欄 ${stop.properties.operator}` : stop.properties.operator;
  const originLabel = stop.properties.source_kind === 'national'
    ? [source, operator].filter(Boolean).join(' · ')
    : [guide?.summary, source, !guide ? stop.properties.operator : undefined].filter(Boolean).join(' · ');
  return {
    id: stopId(stop), name: stopName(stop), direction, headline, originLabel,
    number: guide?.assignment_hold ? null : guide?.number || null,
    source, notes,
  };
}

/** Keep map hover text short; the selected-stop panel carries directions and source details. */
export function choiceHoverLabel(stop: BusFeature): string {
  const text = choiceText(stop);
  return `${text.name}${text.number ? ` ${text.number}のりば` : ''}`;
}

/** Screen readers retain the full context that is intentionally omitted from the visual tooltip. */
export function choiceAccessibleLabel(stop: BusFeature): string {
  const text = choiceText(stop);
  return [choiceHoverLabel(stop), text.originLabel, ...text.notes, text.id].join(' ');
}

/** A completed choice closes the temporary map chooser; the drawer can reopen it. */
export function choiceReducer(state: StopChoiceSession | null, action: StopChoiceAction): StopChoiceSession | null {
  if (action.type === 'close') return null;
  if (action.type === 'open') {
    const ids = [...new Set(action.ids.filter(Boolean))];
    return ids.length < 2 ? null : {
      ids, kind: action.kind,
      listOpen: action.list ?? action.kind === 'related', available: null,
    };
  }
  if (!state) return state;
  if (action.type === 'selection') return null;
  if (action.type === 'list') return state.listOpen === action.open ? state : { ...state, listOpen: action.open };
  if (state.available === action.available) return state;
  return {
    ...state, available: action.available,
    listOpen: state.listOpen || (state.available === null && !action.available),
  };
}
