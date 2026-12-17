import type { ShoppingFeature } from './types';
import { SHOPPING_CATEGORIES } from './facilityCatalog.ts';
import { validateRegistryReview, type RegistryReview } from './facilityRegistry.ts';

export interface FreshnessReview {
  status: 'closed' | 'temporarily_closed' | 'operating' | 'registered' | 'changed' | 'scheduled_change';
  event: 'closed' | 'temporary_closure' | 'opened' | 'listed' | 'food_registration' | 'renamed' | 'service_change' | 'scheduled_closure';
  effective_at: string | null; checked_at: string; summary: string;
  date_precision?: 'day' | 'month' | 'unknown';
  scope?: 'registered_care_services';
  affected_services?: string[];
  sources: { title: string; url: string }[]; limits: string[];
}
interface CurrentData {
  schema_version: number; checked_at: string;
  updates: { id: string; expected: { name: string; category: string; source_ids: string[]; geometry: ShoppingFeature['geometry'] }; changes: Record<string, string>; review: FreshnessReview; duplicate_of?: string }[];
  verifications?: { id: string; expected: { name: string; category: string; source_ids: string[]; geometry: ShoppingFeature['geometry'] }; changes: Record<string, string>; review: RegistryReview; duplicate_of?: string; duplicate_point?: { coordinates: number[]; source_url: string; source_sha256: string } }[];
  additions: ShoppingFeature[];
}
const validDate = (s: unknown): s is string => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && Number.isFinite(Date.parse(s)) && new Date(s).toISOString().slice(0, 10) === s;
const safeUrl = (s: unknown) => { try { const u = new URL(String(s)); return u.protocol === 'https:' && !u.username && !u.password; } catch { return false; } };
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const categories = new Set<string>(SHOPPING_CATEGORIES.map(c => c.id));
const allowedChanges = new Set(['name', 'category', 'city', 'address', 'search_names']);

export function validateFreshnessReview(r: FreshnessReview, checkedAt: string): void {
  const statusForEvent = { closed: 'closed', temporary_closure: 'temporarily_closed', opened: 'operating', listed: 'operating', food_registration: 'registered', renamed: 'changed', service_change: 'changed', scheduled_closure: 'scheduled_change' };
  if (!r || !Object.hasOwn(statusForEvent, r.event) || statusForEvent[r.event] !== r.status || !validDate(checkedAt) || !validDate(r.checked_at) || r.checked_at > checkedAt || !r.summary?.trim()) throw Error('Invalid freshness event');
  if (r.scope !== undefined || r.affected_services !== undefined) {
    if (r.scope !== 'registered_care_services' || !['closed', 'temporary_closure'].includes(r.event) ||
        !Array.isArray(r.affected_services) || !r.affected_services.length ||
        r.affected_services.some(s => typeof s !== 'string' || !s.trim()) ||
        new Set(r.affected_services).size !== r.affected_services.length) throw Error('Invalid care service event scope');
  }
  // A current listing is not evidence of an opening date. Never invent one from a check/publication date.
  const precision = r.date_precision ?? (r.event === 'listed' ? 'unknown' : 'day');
  if (!['day', 'month', 'unknown'].includes(precision)) throw Error('Invalid date precision');
  if (r.event === 'listed' || r.event === 'food_registration') {
    if (precision !== 'unknown' || r.effective_at !== null) throw Error('Invalid listing date');
  } else if (['closed', 'temporary_closure'].includes(r.event) && precision === 'unknown') {
    if (r.effective_at !== null) throw Error('Unknown closure date must be null');
  } else if (['closed', 'temporary_closure'].includes(r.event) && precision === 'month') {
    if (typeof r.effective_at !== 'string' || !/^\d{4}-(0[1-9]|1[0-2])$/.test(r.effective_at)) throw Error('Invalid closure month');
  } else if (precision !== 'day' || !validDate(r.effective_at)) throw Error('Invalid freshness event date');
  if (r.event !== 'scheduled_closure' && r.effective_at !== null && r.effective_at > r.checked_at) throw Error('Future event cannot be applied as completed');
  if (!Array.isArray(r.sources) || !r.sources.length || r.sources.some(s => !s.title?.trim() || !safeUrl(s.url)) || !Array.isArray(r.limits) || !r.limits.length || r.limits.some(s => typeof s !== 'string' || !s.trim())) throw Error('Missing freshness evidence or limits');
}

/** The point must come from a named official facility record, never a map viewport. */
export function containsOfficialPoint(g: ShoppingFeature['geometry'] | import('geojson').Polygon, p: number[]): boolean {
  if (g.type === 'Point') {
    const radians = (n: number) => n * Math.PI / 180;
    const [lon, lat] = g.coordinates;
    const a = Math.sin(radians(lat - p[1]) / 2) ** 2 +
      Math.cos(radians(lat)) * Math.cos(radians(p[1])) * Math.sin(radians(lon - p[0]) / 2) ** 2;
    return Number.isFinite(a) && 12742000 * Math.asin(Math.min(1, Math.sqrt(a))) <= 50;
  }
  const inRing = (ring: number[][]) => {
    let inside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const a = ring[i], b = ring[j];
      if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0]) inside = !inside;
    }
    return inside;
  };
  const polygons = g.type === 'Polygon' ? [g.coordinates] : g.coordinates;
  return polygons.some(rings => !!rings[0] && inRing(rings[0]) && !rings.slice(1).some(inRing));
}

/** Apply reviewed changes, preserving the original imports and their identifiers. */
export function applyFacilityCurrent(base: ShoppingFeature[], value: unknown): ShoppingFeature[] {
  const data = value as CurrentData;
  if (!data || data.schema_version !== 1 || !validDate(data.checked_at) || !Array.isArray(data.updates) || !Array.isArray(data.additions) || (data.verifications !== undefined && !Array.isArray(data.verifications))) throw Error('Invalid current facility data');
  const byId = new Map(base.map(f => [String(f.id), f]));
  if (byId.size !== base.length) throw Error('Duplicate base facility ID');
  const updates = new Map<string, ShoppingFeature>(), sourceIds = new Set(base.flatMap(f => f.properties.source_ids));
  for (const item of data.updates) {
    const before = byId.get(item.id), expected = item.expected;
    if (!before || updates.has(item.id) || !expected || before.properties.name !== expected.name || before.properties.category !== expected.category || !same(before.properties.source_ids, expected.source_ids) || !same(before.geometry, expected.geometry)) throw Error(`Source drift or duplicate update: ${item.id}`);
    if (!item.changes || Object.entries(item.changes).some(([k, v]) => !allowedChanges.has(k) || typeof v !== 'string' || !v.trim())) throw Error('Forbidden facility change');
    if (item.changes.category && !categories.has(item.changes.category)) throw Error('Invalid changed category');
    validateFreshnessReview(item.review, data.checked_at);
    if (item.review.scope === 'registered_care_services') {
      const originalServices = before.properties.registered_details?.service ?? [];
      if (before.properties.category !== 'social_facility' || !originalServices.length ||
          Object.keys(item.changes).length ||
          !same([...new Set(originalServices)].sort(), [...item.review.affected_services!].sort())) {
        throw Error('Care event must cover every original listed service');
      }
    }
    updates.set(item.id, { ...before, properties: { ...before.properties, ...item.changes, freshness_review: structuredClone(item.review) } });
  }
  const verifications = new Map<string, ShoppingFeature>();
  const allowedVerificationChanges = new Set(['name', 'city', 'address', 'category']);
  for (const item of data.verifications ?? []) {
    const before = byId.get(item?.id), expected = item?.expected;
    if (!before || updates.has(item.id) || verifications.has(item.id) || !expected ||
        before.properties.name !== expected.name || before.properties.category !== expected.category ||
        !same(before.properties.source_ids, expected.source_ids) || !same(before.geometry, expected.geometry)) {
      throw Error(`Source drift or duplicate verification: ${item?.id}`);
    }
    if (!item.changes || Array.isArray(item.changes) || typeof item.changes !== 'object' ||
        Object.entries(item.changes).some(([key, val]) => !allowedVerificationChanges.has(key) || typeof val !== 'string' || !val.trim())) {
      throw Error('Forbidden registry verification change');
    }
    validateRegistryReview(item.review, data.checked_at);
    // Current directories can correct a misclassified facility without inventing an event date.
    const fromCategory = before.properties.category;
    const toCategory = item.changes.category;
    const medicalCorrection = item.review.scope === 'medical_register' && fromCategory === 'hospital' && toCategory === 'clinic';
    const publicUseCorrection = item.review.scope === 'public_facility_directory' && fromCategory === 'park' && ['reference', 'sports_centre'].includes(toCategory);
    const commercialCorrection = ['public_facility_directory', 'operator_directory', 'trade_association_directory', 'regional_business_directory'].includes(item.review.scope) &&
      ((['convenience', 'restaurant'].includes(fromCategory ?? '') && toCategory === 'food_shop') || (fromCategory === 'restaurant' && toCategory === 'reference'));
    if (toCategory !== undefined && ((!categories.has(toCategory) && toCategory !== 'reference') || !(medicalCorrection || publicUseCorrection || commercialCorrection))) {
      throw Error('Forbidden registry category transition');
    }
    verifications.set(item.id, { ...before, properties: { ...before.properties, ...item.changes, registry_review: structuredClone(item.review) } });
  }
  const additions: ShoppingFeature[] = [];
  for (const f of data.additions) {
    const p = f?.properties;
    const foodRegister = p?.verification_status === 'food_register_listing' &&
      (p.category === 'food_shop' || p.category === 'cafe') && p.source === '厚生労働省 食品衛生申請等システム' &&
      p.official_url === 'https://i2fas.mhlw.go.jp/faspub/page/opendatadownload.jsp?param=35000_food_business_all.csv' &&
      p.license === 'PDL-1.0' && p.freshness_review?.event === 'food_registration';
    if (f?.type !== 'Feature' || !/^official-[a-z0-9-]+$/.test(String(f.id)) || byId.has(String(f.id)) || additions.some(a => a.id === f.id) || !p || p.duplicate_of !== undefined || !p.name?.trim() || !p.city?.trim() || !p.official_address?.trim() || !safeUrl(p.official_url) || !categories.has(p.category ?? '') || (!foodRegister && (p.source !== '店舗公式情報' || p.license !== 'official-published-facts' || p.verification_status !== 'official_current_listing')) || !validDate(p.verified_at) || p.verified_at > data.checked_at || p.source_timestamp !== p.verified_at || p.freshness_review?.checked_at !== p.verified_at || !p.location_verification?.trim()) throw Error('Invalid official facility addition');
    if (!Array.isArray(p.source_ids) || !p.source_ids.length || p.source_ids.some(id => !/^official:[a-z0-9:-]+$/.test(id) || sourceIds.has(id)) || new Set(p.source_ids).size !== p.source_ids.length) throw Error('Duplicate or invalid new source ID');
    if (f.geometry?.type !== 'Point' || p.geometry_kind !== 'representative_point' || f.geometry.coordinates.length !== 2 || !f.geometry.coordinates.every(Number.isFinite) || f.geometry.coordinates[0] < 130 || f.geometry.coordinates[0] > 133 || f.geometry.coordinates[1] < 33 || f.geometry.coordinates[1] > 35) throw Error('Invalid official position');
    validateFreshnessReview(p.freshness_review!, data.checked_at);
    if ((!foodRegister && !['opened', 'listed'].includes(p.freshness_review?.event ?? '')) || !p.freshness_review!.sources.some(s => s.url === p.official_url)) throw Error('New facility requires current official evidence');
    p.source_ids.forEach(id => sourceIds.add(id)); additions.push(structuredClone(f));
  }
  const result = [...base.map(f => updates.get(String(f.id)) ?? verifications.get(String(f.id)) ?? f), ...additions];
  const finalById = new Map(result.map(f => [String(f.id), f]));
  const registryAliases = (data.verifications ?? []).filter(u => u.duplicate_of !== undefined || u.duplicate_point !== undefined);
  const aliasIds = new Set([...data.updates.filter(u => u.duplicate_of !== undefined), ...registryAliases].map(u => u.id));
  for (const item of data.updates.filter(u => u.duplicate_of !== undefined)) {
    const alias = finalById.get(item.id)!;
    const canonical = typeof item.duplicate_of === 'string' ? finalById.get(item.duplicate_of) : undefined;
    // Only an explicitly reviewed pair may be consolidated. Never infer duplicates from proximity.
    if (!canonical || canonical.id === alias.id || aliasIds.has(String(canonical.id)) || canonical.properties.duplicate_of ||
        alias.properties.freshness_review?.status !== 'operating' || canonical.properties.freshness_review?.status !== 'operating' ||
        alias.properties.category !== canonical.properties.category || alias.properties.name !== canonical.properties.name ||
        !alias.properties.freshness_review.sources.some(s => canonical.properties.freshness_review!.sources.some(t => t.url === s.url)) ||
        alias.geometry.type !== 'Point' || canonical.geometry.type !== 'Point') throw Error('Invalid duplicate facility relation');
    const [lon, lat] = alias.geometry.coordinates, [otherLon, otherLat] = canonical.geometry.coordinates;
    const metres = Math.hypot((lon - otherLon) * Math.cos(lat * Math.PI / 180) * 111320, (lat - otherLat) * 111320);
    if (!Number.isFinite(metres) || metres > 30) throw Error('Duplicate pair is not the same reviewed site');
    alias.properties.duplicate_of = item.duplicate_of;
  }
  for (const item of registryAliases) {
    const alias = finalById.get(item.id)!;
    const canonical = typeof item.duplicate_of === 'string' ? finalById.get(item.duplicate_of) : undefined;
    const a = alias.properties.registry_review, b = canonical?.properties.registry_review, point = item.duplicate_point;
    // Same-site services remain separate unless both complete registry identities agree.
    if (!canonical || canonical.id === alias.id || aliasIds.has(String(canonical.id)) || canonical.properties.duplicate_of ||
        alias.properties.category !== canonical.properties.category || !a || !b ||
        a.scope !== b.scope || a.registry_id !== b.registry_id || a.official_name !== b.official_name || a.official_address !== b.official_address ||
        !same([...new Set(a.services)].sort(), [...new Set(b.services)].sort()) ||
        !a.sources.some(s => b.sources.some(t => t.url === s.url && t.sha256 === s.sha256)) ||
        ['closed', 'temporarily_closed'].includes(canonical.properties.freshness_review?.status ?? '') ||
        !point || !Array.isArray(point.coordinates) || point.coordinates.length !== 2 || !point.coordinates.every(Number.isFinite) ||
        point.coordinates[0] < 130 || point.coordinates[0] > 133 || point.coordinates[1] < 33 || point.coordinates[1] > 35 ||
        !a.sources.some(s => s.url === point.source_url && s.sha256 === point.source_sha256)) {
      throw Error('Invalid registry duplicate identity or official point evidence');
    }
    if (!containsOfficialPoint(alias.geometry, point.coordinates) || !containsOfficialPoint(canonical.geometry, point.coordinates)) {
      throw Error('Registry duplicate pair is not the same reviewed site');
    }
    alias.properties.duplicate_of = item.duplicate_of;
  }
  return result;
}

/** Scheduled closures stay available; reviewed duplicate records retain direct links only. */
export const facilityChangeReview = (f: ShoppingFeature): FreshnessReview | undefined =>
  f.properties.freshness_review ?? f.properties.audit_review?.operator_closure ?? f.properties.audit_review?.school_closure;
export const facilityAvailable = (f: ShoppingFeature) => !['closed', 'temporarily_closed'].includes(facilityChangeReview(f)?.status ?? '') && !f.properties.duplicate_of;
export function freshnessDateText(r: FreshnessReview, category?: string): string {
  if (r.scope === 'registered_care_services' && r.date_precision === 'unknown') return r.event === 'temporary_closure' ? '未確認（掲載介護サービスの休止を確認）' : '未確認（掲載介護サービスの指定廃止を確認）';
  if (r.event === 'listed') return '未確認（公式の店舗・施設案内を確認して掲載）';
  if (['closed', 'temporary_closure'].includes(r.event) && r.date_precision === 'unknown') return r.event === 'temporary_closure' ? '未確認（一時休止状態を確認）' : category === 'childcare' ? '未確認（閉園状態を確認）' : category === 'library' ? '未確認（閉館状態を確認）' : category === 'school' || category === 'college' ? '未確認（閉校状態を確認）' : '未確認（閉店状態を確認）';
  if (['closed', 'temporary_closure'].includes(r.event) && r.date_precision === 'month') return `${r.effective_at}（年月まで確認）`;
  return r.effective_at ?? '';
}
export function freshnessLabel(f: ShoppingFeature): string {
  const r = facilityChangeReview(f);
  if (!r) return '';
  if (f.properties.audit_review?.operator_closure) return '掲載介護サービスの閉所を運営者資料で確認';
  if (f.properties.audit_review?.school_closure) return '旧学校の廃校を市資料で確認';
  if (r.scope === 'registered_care_services') return r.status === 'temporarily_closed' ? '掲載介護サービスの休止' : '掲載介護サービスの指定廃止';
  if (r.event === 'listed') return '公式掲載確認';
  if (['school', 'college'].includes(f.properties.category ?? '')) {
    if (r.status === 'closed') return '閉校確認';
    if (r.status === 'temporarily_closed') return '休校確認';
  }
  if (f.properties.category === 'childcare') {
    if (r.status === 'closed') return '閉園確認';
    if (r.status === 'temporarily_closed') return '休園確認';
  }
  if (r.status === 'closed' && f.properties.category === 'library') return '閉館確認';
  return { closed: '閉店確認', temporarily_closed: '一時休止確認', operating: '開店・掲載確認', registered: '食品営業の届出・許可情報', changed: '名称・種別変更を確認', scheduled_change: '営業終了予定' }[r.status];
}
