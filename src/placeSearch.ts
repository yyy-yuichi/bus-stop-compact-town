import { categoryOf, FACILITY_GROUPS } from './facilityCatalog.ts';
import { detailText } from './facilityDetails.ts';
import { facilityAvailable } from './facilityFreshness.ts';
import { facilityVisitExclusionLabel, mapLocationLabel } from './facilityMapLocation.ts';
import { auditLabel } from './facilityAudit.ts';
import { municipalityName, stopReading } from './stopReadings.ts';
import { boardingTitle } from './boardingGuide.ts';
import { choiceText } from './stopChoiceModel.ts';
import type { ShoppingCategory } from './facilityCatalog.ts';
import type { BusFeature, ShoppingFeature } from './types';

export function normalizeSearch(text: string): string {
  return text.normalize('NFKC').toLowerCase().replace(/[ァ-ヶ]/g, character => String.fromCharCode(character.charCodeAt(0) - 0x60));
}

const termsOf = (query: string) => normalizeSearch(query).trim().split(/\s+/).filter(Boolean);
const searchable = (parts: (string | undefined)[]) => normalizeSearch(parts.filter(Boolean).join(' ')).replace(/\s/g, '');

export type FacilitySearchEntry = [
  id: string, name: string, city: string, category: ShoppingCategory, text: string,
  representative?: string, visitorNote?: string, exclusion?: string, audit?: string, auditStatus?: string, location?: string
];

export function facilitySearchIndex(facilities: ShoppingFeature[]): FacilitySearchEntry[] {
  return facilities.filter(facilityAvailable).map(facilitySearchEntry);
}

export function facilitySearchEntry(f: ShoppingFeature): FacilitySearchEntry {
    const p = f.properties, category = categoryOf(f);
    const text = searchable([p.name, p.city, p.official_address, p.address, p.search_names, category.name,
      FACILITY_GROUPS.find(g => g.id === category.group)?.name, ...(p.registered_details?.brand ?? []),
      ...(p.registered_details?.branch ?? []), ...(p.registered_details?.cuisine ?? []).map(v => detailText('cuisine', v)),
      ...(p.registry_review?.services ?? (p.registered_details?.service ?? []).map(v => detailText('service', v)))]);
    const entry: FacilitySearchEntry = [String(f.id), p.name, p.city, category.id, text,
      p.release_presentation?.group?.representative, p.visitor_note?.label, facilityVisitExclusionLabel(f),
      p.audit_review && auditLabel(p.audit_review), p.audit_review?.status, mapLocationLabel(p.audit_review?.map_location)];
    while (entry.length > 5 && !entry.at(-1)) entry.pop();
    return entry;
}

export function searchFacilities(query: string, entries: FacilitySearchEntry[]) {
  const terms = termsOf(query);
  if (!terms.length) return [];
  const matches = entries.filter(entry => terms.every(term => entry[4].includes(term)));
  const ids = new Set(matches.map(([id]) => id));
  return matches.filter(([id,,,,,representative]) => !representative || representative === id || !ids.has(representative));
}

export type StopTextCache = WeakMap<BusFeature, { name: string; title: string; text: string; reading: string }>;

export function stopSearchIndex(stops: BusFeature[], boardingSearch = stops.some(stop => !!stop.properties.boarding_guide), cache?: StopTextCache) {
  return stops.map(stop => {
    // A new catalog may add boarding points without changing most national stops.
    // Reuse only text for the identical record. Ranking belongs to the new catalog.
    const saved = cache?.get(stop);
    if (saved) return { stop, boardingSearch, ...saved };
    const p = stop.properties, guide = p.boarding_guide;
    const boardingName = guide?.number ? `${guide.number}のりば` : undefined;
    const rawName = guide?.stop_name || p['name:ja'] || p.name || '';
    const name = searchable([rawName]);
    const reading = !guide?.stop_name && 'name:ja-Hira' in p && typeof p['name:ja-Hira'] === 'string'
      ? searchable([p['name:ja-Hira']]) : stopReading(rawName);
    const text = searchable([guide?.stop_name, p['name:ja'], p.name, p.operator, p.city, boardingName, guide?.summary]);
    const fields = { name, title: name + (boardingName ?? ''), reading, text: reading ? text + ' ' + reading : text };
    cache?.set(stop, fields);
    return { stop, boardingSearch, ...fields };
  });
}

export const hasMunicipality = (query: string) => termsOf(query).some(municipalityName);

// Only format visible rows. Same title, municipality and operator can still
// refer to distinct stops. Use a dated source route, never an inferred direction.
export function stopSearchRows(stops: BusFeature[], areas?: Record<string, string>) {
  const names = new Set<string>();
  const labels = new Set<string>();
  const repeated = new Set<string>();
  const rows = stops.map(stop => {
    const choice = choiceText(stop);
    const city = areas?.[choice.id] || stop.properties.city;
    // Put the distinction (operator) before the shared source, preserving
    // the source's own wording for historical operators and service changes.
    const prefix = choice.source + ' · ';
    const detail = stop.properties.source_kind === 'national' && choice.originLabel.startsWith(prefix)
      ? choice.originLabel.slice(prefix.length) + ' · ' + choice.source : choice.originLabel;
    const label = city && !choice.source.startsWith(city) ? `${city} · ${detail}` : detail;
    const title = boardingTitle(stop);
    const key = title + '\n' + label;
    names.add(title);
    if (labels.has(key)) repeated.add(key);
    labels.add(key);
    return { stop, title, label, key };
  });
  const stopRows = rows.map(({ stop, title, label, key }) => {
    const p = stop.properties;
    const route = p.source_kind === 'national' && repeated.has(key) && p.routes?.[0]?.split(',', 1)[0];
    return { stop, title, label, route: route ? `${p.source_year}年度の路線例　${route}` : undefined };
  });
  return { stopRows, duplicateNames: names.size < rows.length };
}

export function searchStops(query: string, entries: ReturnType<typeof stopSearchIndex>, areas?: Record<string, string>) {
  const tokens = termsOf(query);
  if (!tokens.length) return [];
  const cityIndex = areas ? tokens.findIndex(term => municipalityName(term)) : -1;
  const city = cityIndex < 0 ? undefined : municipalityName(tokens[cityIndex]);
  const terms = city ? tokens.filter((_, i) => i !== cityIndex) : tokens;
  const joined = terms.join('');
  return entries.filter(entry => (!city || (areas?.[String(entry.stop.id)] ?? entry.stop.properties.city) === city)
    && terms.every(term => entry.text.includes(term))).map(entry => {
    const { stop, boardingSearch, name, title, reading } = entry;
    const exact = joined && (name === joined || title === joined || reading === joined);
    const rank = boardingSearch ? (exact ? 4 : terms.every(term => title.includes(term) || reading.includes(term)) ? 2 : 0) + Number(!!stop.properties.boarding_guide) : 0;
    return { stop, rank };
  }).sort((a, b) => b.rank - a.rank).map(item => item.stop);
}

export function searchPlaces(query: string, stops: BusFeature[], facilities: ShoppingFeature[]) {
  const byId = new Map(facilities.map(f => [String(f.id), f]));
  return { facilities: searchFacilities(query, facilitySearchIndex(facilities)).map(([id]) => byId.get(id)!),
    stops: searchStops(query, stopSearchIndex(stops)) };
}
