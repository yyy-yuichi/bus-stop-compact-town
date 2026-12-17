import assert from 'node:assert/strict';
import fs from 'node:fs';
import { attachBoardingGuides } from '../src/boardingGuide.ts';
import { attachBoardingWalks } from '../src/boardingWalking.ts';
import { municipalCatalog, nationalCatalog, nationalCatchmentId } from '../src/stopCatalog.ts';
import { parseCatchment, bakedFacilityCandidates, prepareFacilities, clipCatchment, WALKING_METERS_PER_MINUTE } from '../src/bakedWalking.ts';

import { linkedPositions } from '../src/linkedPositions.ts';
import { readPlaceLink } from '../src/placeLink.ts';
import { reviewedOrigins } from '../src/reviewedOriginMatch.ts';

const read = path => JSON.parse(fs.readFileSync(path, 'utf8'));
const study = read('src/data/boarding-guide-study.json');
const index = read('src/data/boarding-walk-study/index.json');
const raw = [...nationalCatalog(read('public/data/review-national.geojson')).features,
  ...municipalCatalog(read('public/data/review-stops.geojson'), read('public/data/review-routes.json'))];
const stops = attachBoardingGuides(raw, study);
const before = JSON.stringify(stops);
const urls = Object.fromEntries(Object.values(index.stops).filter(e => e.file).map(e => [e.file, `/assets/${e.file}`]));
const attached = attachBoardingWalks(stops, index, urls);
assert.equal(JSON.stringify(stops), before, 'Source stops are not mutated');
assert.equal(attached.filter(s => s.properties.boarding_walk).length, Object.keys(index.stops).length);
const cities = read('src/data/stop-municipalities.json');
const links = read('src/data/regional-timetables.json');
assert.equal(new Set(links.map(r => r.city)).size, 19);
assert(links.every(r => [r.url, r.more].every(u => new URL(u).protocol === 'https:') && r.note.endsWith('。')));
// Also includes 51 boarding positions attached by the dedicated entrance modules.
assert.equal(Object.keys(cities).length, 6207);
assert(Object.values(cities).every(city => links.some(row => row.city === city)));
assert(attached.every(s => links.some(row => row.city === cities[s.id])));
assert(!JSON.stringify(study).includes('drive.google.com/'));
const mapped = new Set();
const origins = new Set();
const destinations = new Set();
for (const s of attached.filter(s => s.properties.source_kind === 'national')) {
  const key = nationalCatchmentId(s);
  const choices = reviewedOrigins(attached, key, s.properties.name);
  if (!choices.length) continue;
  mapped.add(s.id);
  origins.add(key);
  for (const t of choices) {
    assert.equal(cities[t.id], cities[s.id]);
    assert.equal(t.properties.boarding_guide.stop_name, s.properties.name);
    assert.equal(t.id.split(':')[1], key);
    destinations.add(t.id);
  }
}
assert.deepEqual([mapped.size, origins.size, destinations.size], [137, 121, 136]);
assert(destinations.has('walk-adopted:131.18491_34.3708:1'), 'A transfer hub does not change a verified origin ID');
assert.equal(reviewedOrigins(attached, '131.18491_34.3708', '他の停留所').length, 0);
assert.equal(Object.keys(linkedPositions).length,27);
for (const [id, [key, ...targets]] of Object.entries(linkedPositions)) {
  const stop = attached.find(s=>s.id===id);
  assert.equal(nationalCatchmentId(stop),key);
  const name=stop.properties.name;
  const choices=reviewedOrigins(attached,key,name,id);
  assert.deepEqual(choices.map(s=>s.id).sort(),targets.sort(),id);
  for(const c of choices)assert.equal(cities[c.id],cities[id]);
  assert.equal(reviewedOrigins(attached,key,name+'?',id).length,0);
  assert.equal(reviewedOrigins(attached,key,name,'mlit-p11-22-35:0').length,0);
}
assert.equal(reviewedOrigins(attached,'132.21467_34.00874','城ヶ崎','mlit-p11-22-35:3406').length,0);
const routeLinks = read('src/data/stop-timetable-guides.json');
const originals = routeLinks.flatMap(row => {
  assert(row.label && row.note && new URL(row.url).protocol==='https:');
  return row.ids.map(n=>attached.find(t=>t.id==='mlit-p11-22-35:'+n));
});
assert.equal(new Set(originals.map(t=>t.id)).size,88);
assert.equal(new Set(originals.map(nationalCatchmentId)).size,77);
// Stop-specific guidance is independent of walking eligibility. A different
// stop opens through a share link. It never becomes a walk from this stop.
const travel = read('src/data/stop-travel-options.json');
const byStopId = new Map(attached.map(s => [s.id, s]));
const guided = new Set(originals);
for (const [code, row] of Object.entries(travel)) {
  const source = byStopId.get('mlit-p11-22-35:' + code);
  assert(source, code);
  guided.add(source);
  assert(row.more.length || originals.includes(source));
  for (const item of row.more) {
    const url = new URL(item.href);
    assert(item.label && url.protocol === 'https:' && url.hostname !== 'drive.google.com');
  }
  for (const item of [...row.view, ...row.targets]) {
    const place = readPlaceLink(item.href);
    const dest = byStopId.get(place?.id);
    assert(dest && dest.id !== source.id && dest.properties.name === item.name, item.href);
    assert.equal(place.kind, dest.properties.source_kind === 'boarding-study' ? 'boarding' : dest.properties.source_kind);
    if (row.targets.includes(item)) assert.notEqual(source.properties.name, item.name);
  }
}
assert.equal(guided.size, 147); // 139 reviewed again plus 8 with a separate walk already linked
assert.equal(new Set([...guided].map(nationalCatchmentId)).size, 131);
assert.equal(travel[24].targets.length, 0, 'Moved from the original position');
assert.equal(travel[3185].targets.some(t => t.name === '沖部'), false);
const references = attached.filter(s => s.properties.boarding_guide?.evidence==='reference-position');
assert.equal(references.length,41);
const waki=references.filter(s=>s.properties.source_namespace==='waki');
assert.equal(waki.length,23);
assert.equal(new Set(waki.map(s=>s.properties.name)).size,23);
for(const s of references){
  const g=s.properties.boarding_guide;
  const town=waki.includes(s);
  assert(g.number===null && g.directions.length===0 && g.data_notice);
  assert.equal(s.properties.city,cities[s.id]);
  assert.equal(s.properties.source_kind,town?'municipal':'boarding-study');
  assert.equal(readPlaceLink('#kind='+(town?'municipal':'boarding')+'&id='+encodeURIComponent(s.id)+'&minutes=15')?.id,s.id);
  assert.equal(Boolean(s.properties.boarding_walk?.url),s.id!=='sentetsu:Sc62_01');
}
const boundaryDir='src/data/boundary-walk';
const gaps=read('public/data/walk-unreachable.json').stops;
const files=fs.readdirSync(boundaryDir);
assert.equal(files.length,20);
const okibe = parseCatchment(read(boundaryDir+'/131.13275_34.02391.json'));
assert.equal(okibe.snapGap,2.7);
assert.equal(okibe.segments.length,359);
assert.equal(nationalCatchmentId(raw.find(s=>s.id==='mlit-p11-22-35:3185')),'131.13275_34.02391');
assert.notEqual(nationalCatchmentId(raw.find(s=>s.id==='mlit-p11-22-35:3234')),okibe.stopId);
for(const f of files){
  const key=f.slice(0,-5);
  const c=parseCatchment(read(boundaryDir+'/'+f));
  assert.equal(c.stopId,key);
  assert(c.snapGap<=30 && !Object.hasOwn(gaps,key));
  assert.deepEqual(c.origin,key.split('_').map(Number));
  assert(raw.some(s=>s.properties.source_kind==='national'&&nationalCatchmentId(s)===key));
}
const facilities = prepareFacilities([...read('public/data/shopping.geojson').features, ...read('public/data/civic-facilities.geojson').features]);
const results = {};
let count = 0;
for (const [id, entry] of Object.entries(index.stops)) {
  assert.deepEqual(entry.origin, study.guides[id].source_coordinates);
  if (!entry.file) {
    assert(entry.gap == null || entry.gap > index.snap_limit, `${id}: Missing catchment needs a recorded connection gap`);
    continue;
  }
  const catchment = parseCatchment(read(`src/data/boarding-walk-study/${entry.file}`));
  assert.equal(catchment.stopId, id);
  assert.deepEqual(catchment.origin, entry.origin);
  assert(catchment.snapGap <= 30 || catchment.approach, `${id}: A long connection needs a saved walking approach`);
  for (const minutes of [5, 10, 15]) {
    const clipped = clipCatchment(catchment, minutes * WALKING_METERS_PER_MINUTE);
    assert(clipped.segments.every(s => Math.max(s.d1, s.d2) <= clipped.budget));
  }
  if (study.guides[id].group_id.startsWith('hub:') || id.startsWith('hikari:4_') || study.guides[id].number === '1' || ['hikari:1_01', 'iwakuni:684_01', 'iwakuni:684_02', 'iwakuni:i-438_01', 'iwakuni:i-439_01', 'iwakuni:i-319_01', 'iwakuni:108_01', 'iwakuni:176_01'].includes(id)) {
    const candidates = bakedFacilityCandidates(catchment, facilities);
    results[id] = [5, 10, 15].map(m => candidates.filter(c => c.meters <= m * WALKING_METERS_PER_MINUTE).length);
  }
  count++;
}
for (const id of ['hikari:4_01', 'hikari:4_02', 'hikari:1_01', 'iwakuni:684_01', 'iwakuni:684_02']) {
  assert(index.stops[id].file, `${id} must have its own walking catchment`);
  assert(results[id].every(n => n > 0));
}
assert.notEqual(index.stops['hikari:4_01'].file, index.stops['hikari:4_02'].file);
const wrong = structuredClone(index);
wrong.stops['hikari:4_01'].origin = index.stops['hikari:4_02'].origin;
assert.throws(() => attachBoardingWalks(stops, wrong, urls), /origin mismatch/);
assert.throws(() => attachBoardingWalks(stops, index, {}), /Missing boarding walk file/);
// The original origin keeps its walking catchment and uses the current facility cutoff.
const baselineRaw = read('data-sources/boarding-walking-20260914/national-nishigawara.json');
if (fs.existsSync('work/boarding-walking-20260914/baseline-nishigawara.json')) {
  assert.deepEqual(read('work/boarding-walking-20260914/baseline-nishigawara.json'), baselineRaw, 'Recomputed original catchment exactly matches the published data');
}
if (fs.existsSync('work/regional-boarding-20260914/baseline-nishigawara.json')) {
  assert.deepEqual(read('work/regional-boarding-20260914/baseline-nishigawara.json'), baselineRaw, 'Regional graph retains the original walking method');
}
const baseline = parseCatchment(baselineRaw);
if (fs.existsSync('work/western-hubs-20260914/baseline-nishigawara.json')) assert.deepEqual(read('work/western-hubs-20260914/baseline-nishigawara.json'), baselineRaw);
for (const id of ['node/3640500398','node/3640500395','node/3640500394','node/6282455344','node/6282455343']) {
  assert(index.stops[id].file);
  assert(results[id].every(n => n > 0));
}
for (const id of ['node/3640500397','node/3640500396','node/3640475990']) assert(!index.stops[id]);
assert.notEqual(index.stops['node/3640500395'].file, index.stops['node/3640500394'].file);
const baseCandidates = bakedFacilityCandidates(baseline, facilities);
const baselineFacilityCount = baseCandidates.filter(c => c.meters <= 1000).length;
assert.equal(baselineFacilityCount, 50);
console.log(JSON.stringify({ baked: count, original_nishigawara_15min: baselineFacilityCount, counts_by_minutes: results }));
