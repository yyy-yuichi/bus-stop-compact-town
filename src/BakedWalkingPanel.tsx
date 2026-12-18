import { useContext, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';
import L from 'leaflet';
import { bakedFacilityCandidates, catchmentFile, clipCatchment, distance, interpolate, parseCatchment, prepareFacilities, walkDataBaseUrl, WALKING_METERS_PER_MINUTE } from './bakedWalking';
import type { Catchment, Coordinate, Segment } from './bakedWalking';
import { focusContent } from './mapLayout';
import type { LoadState, ShoppingFeature } from './types';
import type { BakedWalkingMinutes } from './placeLink';
import BakedFacilityList, { matchesFacilityFilter } from './BakedFacilityList';
import type { FacilityListFilter } from './BakedFacilityList';
import NearbyFacilitiesPanel from './NearbyFacilitiesPanel';
import { hasMapLocationIssue } from './facilityMapLocation';
import { applyEntranceStudy, displayStudyMinutes, entranceInputFor, entranceRouteWithin, entranceStudyFor } from './entranceRouteStudy';
import { linkedEntranceStudy } from './linkedEntranceStudy';
import type { EntranceStudyMode, EntranceRoute } from './entranceRouteStudy';
import EntranceStudyPanel from './EntranceStudyPanel';
import FacilityListJump, { FacilityListJumpSlot } from './FacilityListJump';
import { shunanEntranceCandidate } from './shunanPlatform6';
import { shimonosekiHallCandidate } from './shimonosekiHallEntrance';
import { kudamatsuHallCandidate } from './kudamatsuHallEntrance';
import { yanaiHallCandidate } from './yanaiHallEntrance';
import { hikariHallCandidate } from './hikariHallEntrance';
import { hagiHallCandidate } from './hagiHallEntrance';
import { prefectureHallCandidate } from './prefectureHallEntrance';
import { dailyEntranceCandidate } from './dailyEntranceRoutes';
import { walkingEndpoint } from './EntranceRouteNotice';

interface SteepPiece { a: Coordinate; b: Coordinate; grade: number }

const MIN_STEEP_RUN_M = 25;
const noEntranceRoutes: EntranceRoute[] = [];

function afterActiveDrag(map: L.Map, draw: () => () => void) {
  // Leaflet's map drag handler exposes moving() independently of its enabled state.
  const handler = map.dragging as L.Handler & { moving?: () => boolean };
  let frame = 0;
  let remove: (() => void) | undefined;
  const afterDrag = () => { frame = requestAnimationFrame(start); };
  const start = () => {
    if (handler.moving?.()) map.once('dragend', afterDrag);
    else remove = draw();
  };
  start();
  return () => {
    map.off('dragend', afterDrag);
    cancelAnimationFrame(frame);
    remove?.();
  };
}
const entranceComparison = import.meta.env.VITE_PRESENTATION_RELEASE !== '1' && import.meta.env.VITE_ENTRANCE_COMPARISON === '1';

function steepRuns(segments: Segment[], budget: number): { pieces: SteepPiece[] } {
  const trimmed: (SteepPiece & { length: number })[] = [];
  for (const { a, b, d1, d2, grade } of segments) {
    if (Math.abs(grade) < 5) continue;
    if (d1 > budget && d2 > budget) continue;
    let pa = a, pb = b;
    if (!(d1 <= budget && d2 <= budget)) {
      const t = (budget - d1) / (d2 - d1);
      if (d1 <= budget) pb = interpolate(a, b, t); else pa = interpolate(a, b, t);
    }
    trimmed.push({ a: pa, b: pb, grade, length: distance(pa, pb) });
  }
  if (!trimmed.length) return { pieces: [] };

  // Union-Find: 端点のキー（丸め済み座標の文字列）が一致するセグメント同士を同じrunにまとめる。
  const parent = trimmed.map((_, i) => i);
  const find = (i: number): number => { while (parent[i] !== i) i = parent[i]; return i; };
  const key = (p: Coordinate) => `${p[0].toFixed(5)},${p[1].toFixed(5)}`;
  const byEndpoint = new Map<string, number[]>();
  trimmed.forEach((seg, i) => {
    for (const p of [seg.a, seg.b]) {
      const k = key(p);
      const at = byEndpoint.get(k);
      if (at) { for (const j of at) { const ri = find(i), rj = find(j); if (ri !== rj) parent[ri] = rj; } at.push(i); }
      else byEndpoint.set(k, [i]);
    }
  });
  const runLength = new Map<number, number>();
  trimmed.forEach((seg, i) => { const r = find(i); runLength.set(r, (runLength.get(r) ?? 0) + seg.length); });

  const qualifies = (i: number) => (runLength.get(find(i)) ?? 0) >= MIN_STEEP_RUN_M;
  const pieces = trimmed.filter((_, i) => qualifies(i)).map(({ a, b, grade }) => ({ a, b, grade }));
  return { pieces };
}

// Near to far uses the same distance budget and a muted green ramp.
const RAMP_STOPS: [number, string][] = [
  [0, '#285f4d'],
  [1 / 3, '#508c6b'],
  [2 / 3, '#86ad86'],
  [1, '#b9cba3'],
];

function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function rgbToHex([r, g, b]: [number, number, number]): string {
  return '#' + [r, g, b].map(v => Math.round(v).toString(16).padStart(2, '0')).join('');
}
function rampColor(t: number): string {
  const clamped = Math.max(0, Math.min(1, t));
  for (let i = 1; i < RAMP_STOPS.length; i++) {
    const [t0, c0] = RAMP_STOPS[i - 1];
    const [t1, c1] = RAMP_STOPS[i];
    if (clamped <= t1) {
      const local = t1 === t0 ? 0 : (clamped - t0) / (t1 - t0);
      const rgb0 = hexToRgb(c0), rgb1 = hexToRgb(c1);
      return rgbToHex([0, 1, 2].map(k => rgb0[k] + (rgb1[k] - rgb0[k]) * local) as [number, number, number]);
    }
  }
  return RAMP_STOPS[RAMP_STOPS.length - 1][1];
}

const DISTANCE_BUCKETS = 12;
// The thin slope stripe leaves the distance color visible on either side.
const BASE_WEIGHT = 3;

function bucketByMid(items: { a: Coordinate; b: Coordinate; mid: number }[], budget: number): Coordinate[][][] {
  const buckets: Coordinate[][][] = Array.from({ length: DISTANCE_BUCKETS }, () => []);
  for (const { a, b, mid } of items) {
    const idx = Math.min(DISTANCE_BUCKETS - 1, Math.max(0, Math.floor((mid / budget) * DISTANCE_BUCKETS)));
    buckets[idx].push([a, b]);
  }
  return buckets;
}

function bucketSegments(catchment: Catchment, colorBudget: number): { color: string; lines: Coordinate[][] }[] {
  const items = catchment.segments.map(({ a, b, d1, d2 }) => ({ a, b, mid: (d1 + d2) / 2 }));
  return bucketByMid(items, colorBudget)
    .map((lines, i) => ({ color: rampColor((i + 0.5) / DISTANCE_BUCKETS), lines }))
    .filter(bucket => bucket.lines.length > 0);
}

const STEEP_WEIGHT = 1.3;
const STEEP_TIERS = [
  { min: 5, max: 8, color: '#dc2626' },
  { min: 8, max: Infinity, color: '#7f1d1d' },
];

function groupSteepPieces(pieces: SteepPiece[]): { color: string; lines: Coordinate[][] }[] {
  return STEEP_TIERS
    .map(tier => ({
      color: tier.color,
      lines: pieces.filter(p => Math.abs(p.grade) >= tier.min && Math.abs(p.grade) < tier.max).map(p => [p.a, p.b] as Coordinate[]),
    }))
    .filter(tier => tier.lines.length > 0);
}

function createLegendControl(budget: number, minutes: BakedWalkingMinutes, hasApproach: boolean): L.Control {
  const control = new L.Control({ position: 'bottomleft' });
  control.onAdd = () => {
    const div = L.DomUtil.create('div', 'walking-legend');
    div.setAttribute('role', 'group');
    div.setAttribute('aria-label', '徒歩距離と坂道の凡例');
    const gradient = RAMP_STOPS.map(([t, c]) => `${c} ${Math.round(t * 100)}%`).join(', ');
    // 時速4km換算（分→m）をbudgetに対する割合にして、バーの目盛り位置にする。
    const pct = (minutes: number) => Math.min(100, ((minutes * (4000 / 60)) / budget) * 100);
    // 15分の目盛りはpct=100%になり得る（budgetちょうどか、それを超える換算距離）。
    // 目盛りのspanはabsolute+leftのみでwidthを指定していないため、shrink-to-fit幅は
    // 「コンテナ幅－left」で決まる。left=100%だとその値が0になり、幅の下限は
    // 最小単語幅まで縮む——だが日本語はどの文字の間でも折り返せるので「最小単語」＝
    // 1文字になり、「15分」が1文字ずつ縦に積まれる。whitespace-nowrapで折り返し
    // そのものを禁止して直す（幅の計算結果に関わらず1行を強制する）。
    //
    // 目盛りは -translate-x-1/2 でleft位置に中央揃えする。中間の目盛りはこれで
    // 正しく中央に来るが、両端（left:0%/100%）だとラベルの中心が目盛りぴったりに
    // 来て、幅の半分がバーの外にはみ出す。それ自体はバー上の位置としては正しいが、
    // 見た目上「右にずれて」見え、収まる余白がないと凡例カードの端で詰まる。
    // 目盛り行を余白付きラッパーで包み、行自体の幅・left%の基準（w-40）は変えずに
    // ラッパーだけ左右に広げることで、はみ出す半分を空白側に逃がす。
    // （行そのものにpx-*を足しても効果はない——border-box固定幅では
    // padding分だけcontent areaが狭くなるだけで、絶対配置の基準となる
    // padding boxの幅＝要素の外形幅は変わらないため、はみ出す余白は増えない。）
    //
    // Enlarge both strokes equally so the legend retains their actual ratio.
    div.innerHTML = `
      <details><summary class="legend-summary">徒歩${minutes}分 · 色の見方</summary>
      <p class="text-[10px]">坂道を考慮・時速4km相当</p>
      <div class="walking-legend-ramp">
        <div class="h-2 rounded-full" style="background:linear-gradient(to right, ${gradient})"></div>
        <div class="relative mt-1 h-4 text-[10px]">
          ${[5, 10, 15].map(m => `<span class="absolute -translate-x-1/2 whitespace-nowrap" style="left:${pct(m)}%">${m}分</span>`).join('')}
        </div>
      </div>
      <div class="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
        <span class="font-semibold">坂道</span>
        <span class="inline-flex items-center gap-1"><i class="relative inline-block w-5 shrink-0 rounded-full" style="height:${BASE_WEIGHT * 2}px;background:${rampColor(0.5)}">
          <span class="absolute inset-x-0 top-1/2 -translate-y-1/2 rounded-full" style="height:${STEEP_WEIGHT * 2}px;background:${STEEP_TIERS[0].color}"></span>
        </i>
        <span>5%以上</span></span>
        <span class="inline-flex items-center gap-1"><i class="relative inline-block w-5 shrink-0 rounded-full" style="height:${BASE_WEIGHT * 2}px;background:${rampColor(0.5)}">
          <span class="absolute inset-x-0 top-1/2 -translate-y-1/2 rounded-full" style="height:${STEEP_WEIGHT * 2}px;background:${STEEP_TIERS[1].color}"></span>
        </i>
        <span>8%以上</span></span>
      </div>
      ${hasApproach ? '<p class="mt-1 text-[10px]">青い実線は降車位置からの接続経路、破線は計算上の道路中心線への接続です。</p>' : ''}
      </details>
    `;
    L.DomEvent.disableClickPropagation(div);
    return div;
  };
  return control;
}

// Preserve the 2022 positions. Include the previous extraction boundary
// and locally refreshed roads as URLs, never inline geometry.
const edgeRoads = import.meta.glob('./data/boundary-walk/*.json', { query: '?url&no-inline', import: 'default', eager: true }) as Record<string, string>;
const incompleteGrades = new Set(['131.64393_34.64015', '131.64599_34.63841', '131.64615_34.64017', '132.1172_33.8346']);

export function useUnreachableStops() {
  const [unreachable, setUnreachable] = useState<Record<string, number | null> | null>(null);
  useEffect(() => {
    const abort = new AbortController();
    // This local catalog distinguishes roads that could not be connected from
    // missing files or a failed request to the external data host.
    fetch(`${import.meta.env.BASE_URL}data/walk-unreachable.json`, { signal: abort.signal })
      .then(r => { if (!r.ok) throw Error('unavailable'); return r.json(); })
      .then((data: { stops?: Record<string, number | null> }) => {
        if (!abort.signal.aborted && data?.stops && !Array.isArray(data.stops) && typeof data.stops === 'object' &&
            Object.values(data.stops).every(value => value === null || (typeof value === 'number' && Number.isFinite(value) && value >= 0))) setUnreachable(data.stops);
      }).catch(() => {});
    return () => abort.abort();
  }, []);
  return unreachable;
}

const GENERIC_NO_CATCHMENT_MESSAGE = '使用中の道路データへ接続できず、徒歩圏を表示できません。停留所の位置や道路の収録状況の確認が必要です。';

function noCatchmentMessage(distance: number | null | undefined): string {
  if (distance == null) return GENERIC_NO_CATCHMENT_MESSAGE;
  return `使用中の道路データまで約${distance.toLocaleString('ja-JP', { maximumFractionDigits: 1 })}mあり、30m以内の接続基準を満たさないため、徒歩圏を表示できません。停留所の位置や道路の収録状況の確認が必要です。`;
}

function useCatchment(id: string, origin: Coordinate, knownUnreachable: boolean, dataUrl?: string) {
  const [state, setState] = useState<{ id: string; catchment: Catchment | null; loading: boolean; error: boolean }>({ id, catchment: null, loading: true, error: false });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const abort = new AbortController();
    if (knownUnreachable) {
      setState({ id, catchment: null, loading: false, error: false });
      return () => abort.abort();
    }
    setState({ id, catchment: null, loading: true, error: false });
    fetch(dataUrl ?? `${walkDataBaseUrl()}${catchmentFile(id)}`, { signal: abort.signal })
      .then(r => {
        if (!r.ok) throw Error('Walking catchment unavailable');
        return r.json();
      })
      .then(raw => {
        const catchment = parseCatchment(raw);
        if (catchment.stopId !== id) throw Error('Walking catchment origin mismatch');
        if (distance(catchment.origin, origin) > 2) throw Error('Walking catchment coordinate mismatch');
        if (!abort.signal.aborted) setState({ id, catchment, loading: false, error: false });
      })
      .catch(() => { if (!abort.signal.aborted) setState({ id, catchment: null, loading: false, error: true }); });
    return () => abort.abort();
  }, [id, origin, attempt, knownUnreachable, dataUrl]);
  const current = state.id === id ? state : { id, catchment: null, loading: true, error: false };
  return { ...current, retry: () => setAttempt(n => n + 1) };
}

export default function BakedWalkingPanel({ map, id, catalogStopId = id, origin, dataUrl, unreachable, focused, facilities, facilityState, retryFacilities, onFacility, minutes, scope, onMapFacilities, onEntranceRoutes, originGuide, alternatives }: {
  map: L.Map | null; id: string; origin: Coordinate;
  catalogStopId?: string;
  dataUrl?: string;
  unreachable: Record<string, number | null> | null;
  focused: boolean;
  facilities: ShoppingFeature[]; facilityState: LoadState; retryFacilities: () => void;
  onFacility: (facility: ShoppingFeature, roadMinutes?: number) => void;
  minutes: BakedWalkingMinutes;
  scope: string; onMapFacilities: (scope: string, ids: string[]) => void;
  onEntranceRoutes?: (scope: string, routes: Record<string, EntranceRoute>) => void;
  originGuide?: ReactNode;
  alternatives?: ReactNode;
}) {
  const jumpSlot = useContext(FacilityListJumpSlot);
  // Pin the reviewed national inputs separately from the ordinary external road store.
  const pinnedSource = import.meta.env.VITE_ENTRANCE_STUDY === '1' ? entranceInputFor(id, origin) : null;
  const supplement = edgeRoads[`./data/boundary-walk/${id}.json`];
  const pinnedUrl = pinnedSource ? `${import.meta.env.BASE_URL}data/entrance-walk/${catchmentFile(id)}` : undefined;
  const { catchment, loading, error: catchmentError, retry: retryCatchment } = useCatchment(id, origin, Object.hasOwn(unreachable ?? {}, id), dataUrl ?? pinnedUrl ?? supplement);
  const displayed = useMemo(() => catchment ? clipCatchment(catchment, minutes * WALKING_METERS_PER_MINUTE) : null, [catchment, minutes]);
  const approach = displayed?.approach && displayed.approach.cost <= displayed.budget ? displayed.approach : undefined;
  const steepSummary = useMemo(() => displayed ? steepRuns(displayed.segments, displayed.budget) : null, [displayed]);
  const preparedFacilities = useMemo(() => prepareFacilities(facilities), [facilities]);
  const candidates = useMemo(() => catchment && facilityState === 'ready' ? bakedFacilityCandidates(catchment, preparedFacilities) : [], [catchment, preparedFacilities, facilityState]);
  const study = useMemo(() => import.meta.env.VITE_ENTRANCE_STUDY === '1' && catchment
    ? entranceStudyFor(catchment) ?? linkedEntranceStudy(catchment, origin, candidates, catalogStopId) : null,
    [catchment, origin, candidates, catalogStopId]);
  const [studyMode, setStudyMode] = useState<EntranceStudyMode>('confirmed');
  useEffect(() => { setStudyMode('confirmed'); }, [id]);
  const reviewedEntrance = useMemo(() => facilityState === 'ready'
    ? hikariHallCandidate(id, origin, facilities) ?? hagiHallCandidate(id, origin, facilities)
      ?? prefectureHallCandidate(id, origin, facilities) ?? dailyEntranceCandidate(id, origin, facilities)
    : null, [facilityState, id, origin, facilities]);
  const entranceOnly = !catchment && !!reviewedEntrance;
  const entranceOutside = entranceOnly && reviewedEntrance.meters > minutes * WALKING_METERS_PER_MINUTE;
  const studyResult = useMemo(() => {
    const result = applyEntranceStudy(candidates, study, studyMode);
    const confirmed = reviewedEntrance ?? (catchment && facilityState === 'ready'
      ? shunanEntranceCandidate(id, origin, facilities) ?? shimonosekiHallCandidate(id, origin, facilities)
        ?? kudamatsuHallCandidate(id, origin, facilities) ?? yanaiHallCandidate(id, origin, facilities)
      : null);
    if (!confirmed) return result;
    const list = result.candidates.filter(candidate => candidate.facility.id !== confirmed.facility.id);
    list.push(confirmed);
    list.sort((a, b) => a.meters - b.meters || String(a.facility.id).localeCompare(String(b.facility.id)));
    return { ...result, candidates: list };
  }, [candidates, study, studyMode, catchment, facilityState, id, origin, facilities, reviewedEntrance]);
  useEffect(() => {
    onEntranceRoutes?.(scope, Object.fromEntries(studyResult.candidates.filter(candidate => candidate.entranceRoute).map(candidate => [String(candidate.facility.id), candidate.entranceRoute!])));
  }, [scope, studyResult, onEntranceRoutes]);
  const visibleCandidates = useMemo(() => studyResult.candidates.filter(c => c.meters <= minutes * WALKING_METERS_PER_MINUTE), [studyResult, minutes]);
  const displayedEntranceRoutes = useMemo(() => {
    const routes = studyResult.candidates.flatMap(candidate => candidate.entranceRoute ? [candidate.entranceRoute] : []);
    return routes.length ? routes : noEntranceRoutes;
  }, [studyResult]);
  const [nearbyId, setNearbyId] = useState('');
  const [facilityGroup, setFacilityGroup] = useState<FacilityListFilter>('all');
  useEffect(() => { setFacilityGroup('all'); }, [id]);
  const nearbyFallback = !loading && !catchment && !entranceOnly;
  useEffect(() => { if (!nearbyFallback) onMapFacilities(scope, visibleCandidates.filter(c => entranceOnly || matchesFacilityFilter(c, facilityGroup)).map(c => String(c.facility.id))); }, [scope, visibleCandidates, facilityGroup, onMapFacilities, nearbyFallback, entranceOnly]);

  useEffect(() => {
    if (!map || (!displayed && !entranceOnly)) return;
    return afterActiveDrag(map, () => {
      const group = L.layerGroup().addTo(map);
      const toLatLng = (line: Coordinate[]) => line.map(([lon, lat]) => L.latLng(lat, lon));

      if (displayed && catchment) {
        for (const { color, lines } of bucketSegments(displayed, catchment.budget)) {
          L.polyline(lines.map(toLatLng), { color, weight: BASE_WEIGHT, opacity: 0.9, interactive: false }).addTo(group);
        }
      }
      if (steepSummary) {
        // 5%はバリアフリー道路の縦断勾配の上限、8%は手動車いすの自走限界の目安。
        // 色相の違いだけで2階層を区別する（太さは共通）。
        for (const { color, lines } of groupSteepPieces(steepSummary.pieces)) {
          L.polyline(lines.map(toLatLng), { color, weight: STEEP_WEIGHT, lineCap: 'round', opacity: 1, interactive: false }).addTo(group);
        }
      }
      if (approach) {
        L.polyline(toLatLng(approach.points), { color: '#075985', weight: 4, interactive: false }).addTo(group);
      }
      let entranceRenderer: L.SVG | undefined;
      for (const route of displayedEntranceRoutes) {
        const line = entranceRouteWithin(route, minutes * WALKING_METERS_PER_MINUTE);
        if (line.length < 2) continue;
        if (route.endLabel) entranceRenderer ??= L.svg();
        L.polyline(toLatLng(line), { color: '#5b21b6', weight: 5, opacity: 0.9, interactive: false,
          ...(route.endLabel ? { renderer: entranceRenderer, className: 'verified-entrance-line' } : {}) }).addTo(group);
        if (route.endLabel && route.meters <= minutes * WALKING_METERS_PER_MINUTE) {
          const end = route.points.at(-1)!;
          L.circleMarker([end[1], end[0]], { radius: 5, color: '#5b21b6', fillOpacity: 1 })
            .bindTooltip(route.endLabel, { permanent: true, direction: 'top' }).addTo(group);
        }
        if (route.startLabel) {
          const start = route.points[0];
          L.circleMarker([start[1], start[0]], { radius: 5, color: '#5b21b6', fillOpacity: 1 })
            .bindTooltip(route.startLabel).addTo(group);
        }
      }
      const roadJoin = approach?.points[approach.points.length - 1] ?? origin;
      if (catchment && (approach || !catchment.approach)) {
        L.polyline(toLatLng([roadJoin, catchment.snap]), { color: '#334155', weight: 3, dashArray: '3 5', interactive: false }).addTo(group);
      }
      L.circleMarker([origin[1], origin[0]], { radius: 10, fillColor: '#174f9d', fillOpacity: 1, color: 'white', weight: 3, interactive: false }).addTo(group);
      const legend = catchment ? createLegendControl(catchment.budget, minutes, !!approach) : null;
      legend?.addTo(map);
      return () => { group.remove(); entranceRenderer?.remove(); legend?.remove(); };
    });
  }, [map, catchment, displayed, approach, origin, steepSummary, minutes, displayedEntranceRoutes, entranceOnly]);

  useEffect(() => {
    if (!map || !focused || loading) return;
    let west = origin[0], east = origin[0], south = origin[1], north = origin[1];
    const include = ([lon, lat]: Coordinate) => {
      west = Math.min(west, lon); east = Math.max(east, lon);
      south = Math.min(south, lat); north = Math.max(north, lat);
    };
    for (const { a, b } of displayed?.segments ?? []) { include(a); include(b); }
    for (const point of approach?.points ?? []) include(point);
    for (const route of displayedEntranceRoutes) {
      for (const point of entranceRouteWithin(route, minutes * WALKING_METERS_PER_MINUTE)) include(point);
    }
    const bounds = L.latLngBounds([south, west], [north, east]);
    return afterActiveDrag(map, () => {
      const focus = () => focusContent(map, bounds, 17);
      focus();
      map.on('resize', focus);
      return () => { map.off('resize', focus); };
    });
  }, [map, id, displayed, approach, origin, focused, loading, displayedEntranceRoutes, minutes]);

  const hasFacilityList = !loading && !catchmentError && !entranceOutside && facilityState === 'ready'
    && visibleCandidates.some(candidate => entranceOnly || matchesFacilityFilter(candidate, facilityGroup));
  return <>
    {originGuide && hasFacilityList && jumpSlot && createPortal(<FacilityListJump entranceOnly={entranceOnly} />, jumpSlot)}
    {originGuide}
    <section className="walking-panel mb-7" aria-labelledby="walk-title">
      <h3 id="walk-title" className="baked-walking-title text-sm font-semibold">徒歩圏</h3>
      {supplement && (id === '132.1061_33.83418' || id === '132.1172_33.8346') && alternatives}
      {supplement && <p className="helper-text">{id === '131.13275_34.02391' ? 'サンデン交通の「沖部」です。ねたろう号の同名の停留所とは位置が違います。' : ''}国の資料の位置から、周辺の道を補って計算しました。今の乗り場や横断場所はご確認ください。{incompleteGrades.has(id) && '一部の道は標高がなく、坂を十分に反映できない場合があります。'}</p>}
      {study && facilityState === 'ready' && <EntranceStudyPanel source={study} candidates={candidates} mode={studyMode} onMode={setStudyMode}
        minutes={minutes} mismatches={studyResult.mismatches} comparison={entranceComparison}
        showFacilityList={!originGuide && !entranceComparison && hasFacilityList} />}
      {catchmentError ? <section className="mt-4 rounded-2xl border border-amber-200 bg-amber-50 p-4" role="status">
        <p className="text-sm">徒歩圏のデータを読み込めませんでした。</p><button className="mt-3 min-h-11 rounded-lg border bg-white px-4 text-sm" onClick={retryCatchment}>再読み込み</button>
    </section> : loading ? <p className="mt-4 text-sm" role="status">徒歩圏を準備しています…</p> : <>
      {!catchment && !entranceOnly ? <>
        <div className="road-unavailable rounded-xl bg-amber-50 p-3 text-sm" role="status">
          <p className="font-semibold">この位置からは徒歩時間を計算できません</p>
          {import.meta.env.VITE_PRESENTATION_RELEASE === '1' && <p>行き先や、ほかの停留所の案内は、上の「時刻表を確認」から探せます。</p>}
          <details><summary>地図の道につながらない理由</summary><p>{noCatchmentMessage(unreachable?.[id])}</p></details>
        </div>
        {alternatives}
      </> : <>
        {(id === '131.40382_34.40861' || id === '131.40394_34.4086') && alternatives}
        {entranceOnly && <div className="mt-5 rounded-xl bg-amber-50 p-4 text-sm" role="status">
          {entranceOutside
            ? <>
              <p>{reviewedEntrance.facility.properties.name}の{walkingEndpoint(reviewedEntrance.entranceRoute)}までの目安 約{displayStudyMinutes(reviewedEntrance.meters)}分。この経路は徒歩{minutes}分圏外です。</p>
              <p className="mt-1 text-xs">{reviewedEntrance.entranceRoute?.note}</p>
            </>
            : <p>{reviewedEntrance.facility.properties.name}の{walkingEndpoint(reviewedEntrance.entranceRoute)}までの経路を掲載しています。</p>}
          <p>時間を調べたのはこの経路だけです。周辺施設の徒歩圏は未計算です。</p>
        </div>}
        {!entranceOutside && <BakedFacilityList key={id} candidates={visibleCandidates} group={facilityGroup} onGroup={setFacilityGroup} minutes={minutes} state={facilityState} retry={retryFacilities} onFacility={onFacility} hasExcludedLocations={facilities.some(hasMapLocationIssue)} entranceOnly={entranceOnly} />}
      </>}
    </>}
    {supplement && catchment && !loading && <details key={id} className="boarding-evidence" onToggle={e => setNearbyId(e.currentTarget.open ? id : '')}>
      <summary>直線で1km以内の施設も見る（徒歩圏とは別）</summary>
      {nearbyId === id && <NearbyFacilitiesPanel comparison origin={origin} facilities={facilities} state={facilityState} retry={retryFacilities} onFacility={onFacility} scope={scope} />}
    </details>}
    {nearbyFallback && <NearbyFacilitiesPanel key={id} origin={origin} facilities={facilities} state={facilityState} retry={retryFacilities} onFacility={onFacility} scope={scope} onMapFacilities={onMapFacilities} />}
    </section>
  </>;
}
