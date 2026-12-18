import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { linkedEntranceStudy } from '../src/linkedEntranceStudy.ts';
import { entranceInputFor, entranceStudyFor, applyEntranceStudy, displayStudyMinutes, entranceRouteWithin } from '../src/entranceRouteStudy.ts';
import { parseCatchment, prepareFacilities, bakedFacilityCandidates, WALKING_METERS_PER_MINUTE } from '../src/bakedWalking.ts';
import { applyFacilityCurrent } from '../src/facilityFreshness.ts';
import { applyFacilityAudit } from '../src/facilityAudit.ts';
import { applyFacilityContacts } from '../src/facilityContact.ts';
import { applyFacilityGuidance } from '../src/facilityGuidance.ts';
const read = path => JSON.parse(fs.readFileSync(path, 'utf8'));
const source = read('src/data/entrance-route-study.json');
const catalog = read('public/data/review-national.geojson').features;
const data = name => read(`public/data/${name}`);
const facilities = applyFacilityGuidance(applyFacilityContacts(applyFacilityAudit(applyFacilityCurrent(
  ['shopping.geojson', 'civic-facilities.geojson'].flatMap(name => data(name).features), data('facility-current.json')),
  data('facility-audit.json')), data('facility-contacts.json')), data('facility-guidance.json'));
const prepared = prepareFacilities(facilities);
let selected = 0, outside = 0, pairs = 0, indoor = 0, provisional = 0;
const counts = [0, 0, 0];
for (const feature of catalog) {
  const origin = feature.geometry.coordinates;
  const id = origin.map(value => Number(value.toFixed(5))).join('_');
  if (Object.hasOwn(source.origins, id)) {
    assert.ok(entranceInputFor(id, origin)); selected++;
  } else { assert.equal(entranceInputFor(id, origin), null); outside++; }
}
assert.equal(selected, 24); assert.equal(outside, 4394);
for (const [id, origin] of Object.entries(source.origins)) {
  const raw = parseCatchment(read(`public/data/entrance-walk/${id}.json`));
  assert.ok(entranceStudyFor(raw));
  assert.equal(entranceInputFor(`boarding:${id}`, origin.origin), null);
  assert.equal(entranceInputFor(id, [origin.origin[0] + 0.001, origin.origin[1]]), null);
  assert.equal(entranceStudyFor({ ...raw, origin: [raw.origin[0] + 0.000001, raw.origin[1]] }), null);
  const base = bakedFacilityCandidates(raw, prepared);
  const result = applyEntranceStudy(base, entranceStudyFor(raw), 'confirmed');
  assert.deepEqual(result.mismatches, []);
  const affected = new Set(origin.pairs.map(pair => pair.facilityId));
  for (const item of result.candidates) {
    if (!affected.has(String(item.facility.id))) {
      assert.deepEqual(item, base.find(before => before.facility.id === item.facility.id)); continue;
    }
    assert.ok(item.entranceRoute); pairs++;
    indoor += Number(item.entranceRoute.scope === 'outdoor');
    provisional += Number(item.entranceRoute.provisional);
    [5, 10, 15].forEach((minutes, i) => counts[i] += Number(item.meters <= minutes * WALKING_METERS_PER_MINUTE));
    assert.equal(displayStudyMinutes(item.meters), Math.ceil(item.meters / WALKING_METERS_PER_MINUTE));
    assert.deepEqual(entranceRouteWithin(item.entranceRoute, item.entranceRoute.startMeters), []);
  }
  const drifted = base.map(candidate => affected.has(String(candidate.facility.id)) ? { ...candidate, meters: candidate.meters + 1 } : candidate);
  const held = applyEntranceStudy(drifted, origin, 'confirmed');
  assert.equal(held.mismatches.length, affected.size);
  assert.ok(held.candidates.every(candidate => candidate.entranceRoute === undefined));
  if (id === '130.94718_33.99507') {
    assert.deepEqual([5, 10, 15].map(minutes => result.candidates.filter(row => row.meters <= minutes * WALKING_METERS_PER_MINUTE).length), [0, 11, 19]);
    const parks = new Map(result.candidates.map(row => [String(row.facility.id), displayStudyMinutes(row.meters)]));
    for (const [facilityId, expected] of [['osm-way-1112639043', 10], ['osm-way-733766509', 8], ['osm-way-733766130', 9], ['osm-way-733766091', 11]]) assert.equal(parks.get(facilityId), expected);
  }
}
assert.equal(pairs, 26); assert.equal(indoor, 4); assert.equal(provisional, 1);
assert.deepEqual(counts, [4, 19, 26]);
console.log(JSON.stringify({ nationalPins: selected, otherNationalPinsRejected: outside, origins: Object.keys(source.origins).length, pairs, indoor, provisional, counts }));

// Only a directed final road edge with an identical join can reuse an entrance trace.
// For offline tests replay the reviewed national edge with its recorded endpoint costs.
// Pass the public walk file directory as argv[2] to check the complete public roads.
const linked = read('src/data/boarding-entrance-links.json');
const board = read('src/data/boarding-walk-study/index.json').stops;
const linkedCounts = [0, 0, 0];
const checked = new Set();
for (const link of linked) {
  const donor = source.origins[link.source].pairs.find(p => p.facilityId === link.facilityId);
  assert.equal(createHash('sha256').update(JSON.stringify(donor.primary.points)).digest('hex'),link.pointsSha256);
  assert.deepEqual(donor.currentRoadPoint, link.roadPoint);
  assert.deepEqual(donor.primary.points[0],link.roadPoint);
  assert.deepEqual(donor.primary.points.at(-1),link.entrance);
  const raw = parseCatchment(read('public/data/entrance-walk/'+link.source+'.json'));
  const edge = raw.segments.find(s => JSON.stringify(s.d1<s.d2?[s.a,s.b]:[s.b,s.a])===JSON.stringify(link.incoming));
  assert(edge && !edge.steps);
  assert((edge.d1<edge.d2?edge.grade:-edge.grade)===link.gradeAlongRoad);
  assert(Math.min(edge.d1,edge.d2)<donor.currentMeters && donor.currentMeters<=Math.max(edge.d1,edge.d2));
  for (const stop of link.stops) {
    const [d1,d2] = edge.d1<edge.d2?stop.cost:[...stop.cost].reverse();
    const c = !stop.rows ? parseCatchment(read('src/data/boarding-walk-study/'+board[stop.id].file))
      : process.argv[2] ? parseCatchment(read(process.argv[2]+'/'+stop.id+'.json'))
      : {stopId:stop.id, origin:stop.origin, budget:1000, segments:[{...edge,d1,d2}]};
    assert.equal(c.stopId,stop.id);
    assert.deepEqual(c.origin,stop.origin);
    const candidates = bakedFacilityCandidates(c,prepared);
    const originsToCheck = stop.rows ? stop.rows.map(n=>catalog.find(f=>f.properties.source_row===n))
      : [{id:stop.id,geometry:{coordinates:board[stop.id].origin}}];
    for (const {id,geometry} of originsToCheck) {
      assert(!checked.has(id)); checked.add(id);
      const o = geometry.coordinates;
      assert.deepEqual(o,stop.registered??stop.origin);
      const study = linkedEntranceStudy(c,o,candidates,id);
      assert(study,id);
      const result = applyEntranceStudy(candidates,study,'confirmed');
      assert.deepEqual(result.mismatches,[]);
      const active = result.candidates.filter(x=>x.entranceRoute);
      assert.equal(active.length,1);
      const route = active[0].entranceRoute;
      assert.deepEqual(route.points,donor.primary.points);
      assert.equal(route.startMeters,stop.roadMeters);
      assert.equal(route.meters,stop.roadMeters+(donor.primary.meters-donor.primary.startMeters));
      for (const [j,mins] of [5,10,15].entries()) {
        const budget = mins*WALKING_METERS_PER_MINUTE;
        if (route.meters<=budget) linkedCounts[j]++;
        assert.equal(displayStudyMinutes(route.meters)<=mins,route.meters<=budget);
        if (budget<route.meters) assert.notDeepEqual(entranceRouteWithin(route,budget).at(-1),link.entrance);
      }
      assert.equal(linkedEntranceStudy(c,o,candidates,'other:'+id),null);
      assert.equal(linkedEntranceStudy(c,[o[0]+1e-10,o[1]],candidates,id),null);
      assert.equal(linkedEntranceStudy({...c,origin:[c.origin[0],c.origin[1]+1e-10]},o,candidates,id),null);
      assert.equal(linkedEntranceStudy({...c,segments:[{...edge,d1:d2,d2:d1}]},o,candidates,id),null);
      assert.equal(linkedEntranceStudy(c,o,[],id),null);
      const candidate = candidates.find(x=>x.facility.id===link.facilityId);
      assert.equal(linkedEntranceStudy(c,o,[{...candidate,roadPoint:[link.roadPoint[0]+1e-10,link.roadPoint[1]]}],id),null);
      assert.equal(linkedEntranceStudy(c,o,[{...candidate,meters:candidate.meters+1}],id),null);
    }
  }
}
assert.equal(checked.size,34);
assert.deepEqual(linkedCounts,[2,6,26]);
console.log(JSON.stringify({linkedRegistrations:checked.size, within:linkedCounts, over15:checked.size-linkedCounts[2]}));
