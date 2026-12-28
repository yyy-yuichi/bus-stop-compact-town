import assert from 'node:assert/strict';
import fs from 'node:fs';
import { applyReleaseFacilityAdditions, applyReleaseTemporaryClosures } from '../src/facilityReleaseAdditions.ts';
import { applyFacilityAudit } from '../src/facilityAudit.ts';
import { applyFacilityContacts } from '../src/facilityContact.ts';
import { applyFacilityGuidance } from '../src/facilityGuidance.ts';
import { isFacilityWalkingCandidate } from '../src/facilityMapLocation.ts';
import { applyFacilityPresentation } from '../src/facilityPresentation.ts';
import { searchPlaces } from '../src/placeSearch.ts';
import { categoryOf } from '../src/facilityCatalog.ts';

const read = name => JSON.parse(fs.readFileSync(`public/data/${name}`, 'utf8'));
const raw = ['shopping.geojson', 'civic-facilities.geojson'].flatMap(name => read(name).features);
const reviews = read('facility-current.json');
const additions = read('facility-release-additions.json');
const audited = applyFacilityAudit(applyReleaseFacilityAdditions(raw, reviews, additions), read('facility-audit.json'));
const result = applyFacilityGuidance(applyFacilityContacts(applyReleaseTemporaryClosures(audited, additions),
  read('facility-contacts.json')), read('facility-guidance.json'));
const ids = new Map(result.map(f => [f.id, f]));
const presented = applyFacilityPresentation(result, additions);
const changes = new Map(additions.presentation.map(row => [row.id, row]));
assert.equal(changes.size, 53);
assert.equal(changes.get('official-hagi-yutori-tamagawa').building.way,572935444);
assert.equal(changes.get('official-hagi-yutori-tamagawa').expected.category,'food_shop');
assert.deepEqual(presented.map(f => f.id), result.map(f => f.id));
for (const f of presented) {
  const original = ids.get(f.id);
  if (!changes.has(f.id)) assert.equal(f, original);
  else {
    const change = changes.get(f.id);
    if (change.building) {
      assert.deepEqual(f.geometry, {type:'MultiPolygon', coordinates:[[change.building.ring]]});
      assert.deepEqual(original.geometry,change.expected.geometry);
      assert.equal(f.properties.geometry_kind,change.building.area ? 'facility_area' : 'building');
    } else assert.equal(f.geometry, original.geometry);
    assert.equal(f.properties.guide_review, original.properties.guide_review);
    assert.equal(f.properties.source_ids, original.properties.source_ids);
    assert.equal(f.properties.duplicate_of, original.properties.duplicate_of);
  }
}
const find = query => searchPlaces(query, [], presented).facilities;
const buildings = additions.presentation.filter(x=>x.building);
assert.equal(buildings.length,9);
const oldAtlas = presented.find(f=>f.id==='osm-way-561529898');
const newAtlas = presented.find(f=>f.id==='official-mrk09-atlas-hagi');
assert.equal(oldAtlas.properties.guide_review.location, 'old_point');
assert.equal(isFacilityWalkingCandidate(oldAtlas), false);
assert.equal(isFacilityWalkingCandidate(newAtlas), true);
assert.equal(changes.get(newAtlas.id).building.way,1366110208);
assert.equal(newAtlas.properties.address,'山口県萩市土原420番地');
assert.equal(oldAtlas.properties.release_presentation.related.id, newAtlas.id);
assert.deepEqual(find('アトラス萩').filter(f=>categoryOf(f).id==='supermarket').map(f=>f.id), [newAtlas.id]);
assert(find('アトラス萩').some(f=>f.id==='official-dondon-1380'));
for(const row of buildings) {
  assert(find(row.name).some(f=>f.id===row.id));
  assert(find(row.expected.name).some(f=>f.id===row.id));
}
for (const bad of [ [[0,0],[1,0],[0,1],[0,0]], buildings[0].building.ring.slice(1) ]) {
  const changed = structuredClone(additions);
  changed.presentation.find(x=>x.building).building.ring=bad;
  assert.throws(()=>applyFacilityPresentation(result,changed), /Invalid reviewed building/);
}
assert.equal(find('和田歯科医院').some(p=>p.id==='official-mhlw-3533356402520'),true);
assert.equal(find('くぼた薬局').some(p=>p.id==='official-mhlw-355753'),true);
assert.equal(find('福賀診療所')[0].id,'official-mhlw-3522356404950');
assert.deepEqual(find('福賀診療所')[0].geometry.coordinates, [131.60005587,34.51740028]);
const foods = additions.stores.filter(f => f.properties.verification_status === 'food_register_listing');
assert.equal(foods.length, 6);
for (const f of foods) {
  assert(find(f.properties.name).some(p=>p.id===f.id));
  assert.equal(f.properties.category, f.id==='official-iwakuni-wood-mikawa'?'cafe':'food_shop');
  assert.equal(f.properties.freshness_review.status,'registered');
  assert.equal(f.properties.freshness_review.effective_at,null);
}
const renamedFood = structuredClone(additions);
renamedFood.stores.find(f=>f.id===foods[0].id).properties.category='supermarket';
assert.throws(()=>applyReleaseFacilityAdditions(raw,reviews,renamedFood), /Invalid official facility addition/);
assert.equal(categoryOf(find('道の駅上関海峡')[0]).id, 'food_shop');
assert.equal(find('ウエスタまるき美祢店')[0].id,'osm-node-5257020071');
const halls = new Set(['fuji-yamaguchi', 'osm-node-4098812296']);
assert.deepEqual(find('フジグラン山口').filter(f => halls.has(f.id)).map(f => f.id), ['fuji-yamaguchi']);
assert.deepEqual(find('フジグラン山口 食品館').map(f => f.id), ['osm-node-4098812296']);
assert.deepEqual(find('フジグラン山口 生活館').map(f => f.id), ['fuji-yamaguchi']);
assert.equal(categoryOf(presented.find(f => f.id === 'osm-node-4355096689')).id, 'mall');
assert.equal(categoryOf(presented.find(f => f.id === 'osm-node-4355083195')).id, 'supermarket');
assert(!isFacilityWalkingCandidate(presented.find(f => f.id === 'osm-node-13154614556')));
assert.deepEqual(find('おみやげ街道 新山口新幹線改札内店').map(f => f.id), ['osm-node-13154614556']);
for (const row of changes.values()) {
  if (row.group?.kind !== 'duplicate' || row.id !== row.group.representative) continue;
  const group = [...changes.values()].filter(other => other.group?.representative === row.id);
  assert.deepEqual(find(row.name).filter(f => group.some(g => g.id === f.id)).map(f => f.id), [row.id]);
}
const badGroup = structuredClone(additions);
badGroup.presentation[0].group.representative = 'unrelated';
assert.throws(() => applyFacilityPresentation(result, badGroup), /Invalid facility group/);
const badShape = structuredClone(additions);
badShape.presentation[0].expected.geometry.coordinates = [];
assert.throws(() => applyFacilityPresentation(result, badShape), /source drift/);
const sukiya = ['osm-way-477623025', 'osm-node-9472329369'];
assert.deepEqual(find('190号宇部西割店').map(f => f.id), [sukiya[0]]);
assert.deepEqual(find('すき家 西割店').map(f => f.id), [sukiya[0]]);
for (const id of sukiya) {
  const before = audited.find(f => f.id === id);
  const after = presented.find(f => f.id === id);
  assert.deepEqual(after.geometry, before.geometry);
  assert.deepEqual(after.properties.audit_review, before.properties.audit_review);
  assert.notEqual(after.properties.freshness_review?.event, 'temporary_closure');
  assert.equal(isFacilityWalkingCandidate(after), id === sukiya[0]);
}
// Exercise the closure overlay even when no current store has an active notice.
const closure = {checked_at: '2026-11-23', temporary_closures: sukiya.map(id => ({
  id, expected: changes.get(id).expected, review: {
    status:'temporarily_closed', event:'temporary_closure', effective_at:'2026-11-09',
    checked_at:'2026-11-23', summary:'改装工事による一時休業',
    sources:[{title:'店舗案内', url:'https://maps.sukiya.jp/jp/detail/601.html'}],
    limits:['当時の休業告知を使ったテストです。']
  }
}))};
const closed = applyReleaseTemporaryClosures(audited, closure);
assert.equal(searchPlaces('190号宇部西割店', [], closed).facilities.length, 0);
for (const id of sukiya) {
  const f = closed.find(f => f.id === id);
  assert.equal(f.properties.freshness_review.event, 'temporary_closure');
  assert(!isFacilityWalkingCandidate(f));
}
const drifted = structuredClone(closure);
drifted.temporary_closures[0].expected.name += '別店舗';
assert.throws(() => applyReleaseTemporaryClosures(audited, drifted), /Source drift/);
const laundry = ids.get('official-bsl-g0330');
assert.equal(laundry.properties.freshness_review.effective_at, '2026-12-25');
assert.equal(laundry.properties.category, 'laundry');
assert.equal(laundry.properties.official_address, '山口県宇部市岬町三丁目6番17号');
assert.deepEqual(laundry.geometry.coordinates, [131.270244, 33.932154]);
assert.match(laundry.properties.visitor_note.note, /街区/);
assert.equal(ids.get('official-secondstreet-32308').properties.freshness_review.event, 'listed');
assert.equal(ids.get('official-secondstreet-32308').properties.freshness_review.effective_at, null);
assert.equal(ids.get('official-jmty-shimonoseki').properties.freshness_review.effective_at, '2026-12-25');
assert.equal(ids.get('official-shimamura-3912').properties.freshness_review.event, 'listed');
assert.equal(ids.get('official-shimamura-3912').properties.freshness_review.effective_at, null);
assert.match(changes.get('aeon-hofu').note, /保険見直し本舗 イオンタウン防府店は本館1階/);
for (const [id, terms, walk] of [
  ['official-bsl-g0330', ['ブルースカイランドリー空港通り店', 'ウェスタまるき空港通り店'], false],
  ['official-secondstreet-32308', ['セカンドストリート下関長府店', 'セカスト下関長府店'], true],
  ['official-jmty-shimonoseki', ['ジモティースポット下関','ジモティー下関'], false],
  ['official-shimamura-3912', ['シャンブル宇部店','シャンブル 宇部'], true],
  ['aeon-hofu', ['保険見直し本舗 イオンタウン防府店','保険見直し本舗防府店'], true],
  ['osm-node-4628665515', ['コスモス 新下関店','コスモスしんしものせき','伊倉新町1丁目1-33'], true],
  ['osm-way-600688031', ['コスモス 東高泊店','コスモスひがしたかどまり','東高泊1048-1'], false],
  ['official-gashapon-amipara-shimonosekiekiminami', ['ガシャポンのデパート下関駅南店','ガシャポンのデパート アミパラ下関駅南店'], true],
  ['official-otakaraya-cf-hirata', ['おたからや 中央フード平田店','おたからや平田店'], true],
  ['official-joyfull-616', ['Joyfull kitchen ゆめシティ店','ジョイフルキッチン ゆめシティ'], true],
  ['official-fantasy-hofu-2626', ['のびっこジャンボ','PRIZE SPOT PALO','TOYS SPOT PALO'], true],
  ['official-mobisq-shimonoseki', ['モビスク シーモール'], true],
  ['official-applenet-0344', ['アップル山口小郡店'], true],
  ['official-applenet-0345', ['アップル宇部小松原店'], true],
]) {
  for (const term of terms) assert.deepEqual(find(term).map(f => f.id), [id], term);
  assert.equal(isFacilityWalkingCandidate(presented.find(f => f.id === id)), walk, id);
}
assert.equal(ids.size, result.length);
assert(additions.civic.length && additions.stores.length);
for (const feature of [...additions.civic, ...additions.stores]) {
  assert.deepEqual(ids.get(feature.id), feature);
  assert(isFacilityWalkingCandidate(ids.get(feature.id)));
}
const duplicate = { ...additions, civic: [...additions.civic, additions.civic[0]] };
for (const [site, tenant] of [
  ['official-amipara-shimonoseki-ekiminami','official-gashapon-amipara-shimonosekiekiminami'],
  ['osm-node-2508259669','official-otakaraya-cf-hirata'],
  ['youmecity','official-joyfull-616'],
  ['seamall','official-mobisq-shimonoseki'],
  ['aeon-hofu','official-fantasy-hofu-2626'],
]) {
  const member = id => presented.find(f => f.id === id).properties.release_presentation;
  assert.equal(member(site).related.id, tenant);
  assert.equal(member(tenant).related.id, site);
  assert.equal(member(tenant).group.kind, 'site');
  assert.equal(member(tenant).group.representative, site);
  assert.deepEqual(find(changes.get(site).name).filter(f => [site, tenant].includes(f.id)).map(f=>f.id), [site]);
}
assert.throws(() => applyReleaseFacilityAdditions(raw, reviews, duplicate), /Invalid civic release addition/);
const misplaced = structuredClone(additions);
misplaced.civic[0].geometry.coordinates[0] = 0;
assert.throws(() => applyReleaseFacilityAdditions(raw, reviews, misplaced), /Invalid civic release addition/);
const wrongName = structuredClone(additions);
wrongName.civic[0].properties.name += '別施設';
assert.throws(() => applyReleaseFacilityAdditions(raw, reviews, wrongName), /disagrees with registry evidence/);
console.log(`Release facilities verified: ${additions.civic.length} civic, ${additions.stores.length} stores, ${result.length} total.`);
