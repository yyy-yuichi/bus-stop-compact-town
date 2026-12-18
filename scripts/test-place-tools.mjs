import { openingHours, phoneHref, detailText } from '../src/facilityDetails.ts';
import { SHOPPING_CATEGORIES } from '../src/facilityCatalog.ts';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { searchPlaces, searchStops, stopSearchIndex, stopSearchRows } from '../src/placeSearch.ts';
import { placeLink, readPlaceLink } from '../src/placeLink.ts';
import { facilityIconMarkup } from '../src/facilityIcons.ts';
import { municipalCatalog, nationalCatalog } from '../src/stopCatalog.ts';

const read = name => JSON.parse(fs.readFileSync(`public/data/${name}`, 'utf8'));
const stops = read('review-national.geojson').features;
// Early batches can contain only national stops even when boarding points arrive later in the catalog.
const sample = [
  { id: 'text', properties: { name: '光駅前' } },
  { id: 'exact', properties: { name: '光駅' } },
  { id: 'boarding', properties: { boarding_guide: { stop_name: '光駅', number: '1' } } },
];
const batched = [...stopSearchIndex(sample.slice(0, 2), true), ...stopSearchIndex(sample.slice(2), true)];
assert.deepEqual(batched, stopSearchIndex(sample));
assert.deepEqual(searchStops('光駅', batched).map(stop => stop.id), ['boarding', 'exact', 'text']);
assert.deepEqual(searchStops('光駅', stopSearchIndex(sample.slice(0, 2))).map(stop => stop.id), ['text', 'exact']);
// The catalog first contains national stops, then includes individual boarding points.
// Warming the first catalog cannot freeze priority or reuse text for a replacement record.
const cache = new WeakMap();
const early = stopSearchIndex(sample.slice(0, 2), false, cache);
const complete = stopSearchIndex(sample, true, cache);
assert.deepEqual(complete, batched);
assert.deepEqual(searchStops('光駅', early).map(stop => stop.id), ['text', 'exact']);
const changed = { ...sample[1], properties: { name: '別の駅' } };
assert.deepEqual(searchStops('光駅', stopSearchIndex([changed], true, cache)), []);
const facilities = read('shopping.geojson').features;
const municipal = municipalCatalog(read('review-stops.geojson'), read('review-routes.json'));
// A reading must find the same operators as the written name, not merge
// four records at one location or silently choose an operator.
const areas = JSON.parse(fs.readFileSync('src/data/stop-municipalities.json', 'utf8'));
const nationalRows = nationalCatalog(read('review-national.geojson')).features;
const indexed = stopSearchIndex(nationalRows, true);
const searchIds = query => searchStops(query, indexed, areas).map(s => s.id);
const mine = searchIds('美祢駅');
assert.equal(mine.length, 4);
for (const query of ['みねえき', 'ミネエキ', 'ﾐﾈｴｷ', 'みねし みねえき', '美祢市　ミネエキ']) {
  assert.deepEqual(searchIds(query), mine, query);
}
assert.deepEqual(searchIds('みねえき サンデン'), ['mlit-p11-22-35:1476']);
assert.deepEqual(searchIds('山口市 みねえき'), []);
const { duplicateNames, stopRows } = stopSearchRows(searchStops('みねえき', indexed), areas);
assert(duplicateNames);
assert.equal(new Set(stopRows.map(row => row.label)).size, 4);
assert(stopRows.every(row => row.label.includes('美祢市') && row.label.includes(row.stop.properties.operator)));
const allRows = stopSearchRows(nationalRows, areas).stopRows;
assert.equal(new Set(allRows.map(row => [row.title, row.label, row.route].join(' '))).size, nationalRows.length,
  'National search results should distinguish even equal names in the same city with the same operator');
assert.deepEqual(searchStops('ひかりえき', batched), searchStops('光駅', batched));
const tagged = { id: 'osm', properties: { name: '紅葉橋', 'name:ja-Hira': 'もみじばし' } };
assert.deepEqual(searchStops('モミジバシ', stopSearchIndex([tagged])), [tagged]);
assert.deepEqual(searchStops('もみじばし', stopSearchIndex([{ properties: { name: '紅葉橋' } }])), []);
const municipalitySamples = [
  ['しものせきし', '下関市', 'こっといえき'], ['うべし', '宇部市', 'うべしんかわえき'],
  ['やまぐちし', '山口市', 'しんやまぐちえき'], ['はぎし', '萩市', 'こしがはまえきまえ'],
  ['ほうふし', '防府市', 'ほうふえき'], ['くだまつし', '下松市', 'くだまつえきまえ'],
  ['いわくにし', '岩国市', 'いわくにえき'], ['ひかりし', '光市', 'ひかりえき'],
  ['ながとし', '長門市', 'ながとしえき'], ['やないし', '柳井市', 'やないえきまえ'],
  ['みねし', '美祢市', 'あきよしだい'], ['しゅうなんし', '周南市', 'とくやまえき'],
  ['さんようおのだし', '山陽小野田市', 'あさえき'], ['すおうおおしまちょう', '周防大島町', 'すおうおおしまちょうたちばなちょうしゃまえ'],
  ['わきちょう', '和木町', 'わきえき'], ['かみのせきちょう', '上関町', 'かみのせき'],
  ['たぶせちょう', '田布施町', 'たぶせえきまえ'], ['ひらおちょう', '平生町', 'ひらお'],
  ['あぶちょう', '阿武町', 'なごえきまえ'],
];
assert.deepEqual(new Set(municipalitySamples.map(([, city]) => city)), new Set(Object.values(areas)));
for (const [kana, city, stop] of municipalitySamples) {
  const ids = searchIds(kana + ' ' + stop);
  assert(ids.length && ids.every(id => areas[id] === city), city + ' ' + stop);
  assert.deepEqual(searchIds(kana), stops.filter(s => areas[s.id] === city).map(s => s.id), city);
}
assert.equal(searchPlaces('岩国市', municipal, []).stops.length, 800);
assert.equal(searchPlaces('光市', municipal, []).stops.length, 172);
assert(searchPlaces('光市 あさえ', municipal, []).stops.length === 0, 'Kanji readings must not be invented');
assert(searchPlaces('光市 浅江中学校前', municipal, []).stops.length > 0);
assert(searchPlaces('岩国市 北河内駅', municipal, []).stops.length > 0);
assert.deepEqual(searchPlaces('こすもす', stops, facilities), searchPlaces('ｺｽﾓｽ', stops, facilities));
assert.deepEqual(searchPlaces('こすもす 高栄', stops, facilities).facilities.map(f => f.id), ['cosmos-onoda']);
assert.equal(searchPlaces('コスモス 宇部市', stops, facilities).stops[0].properties.name, 'コスモス東岐波店');
assert(searchPlaces('病院', stops, facilities).facilities.some(f => f.properties.category === 'hospital'));
assert(searchPlaces('まるき', stops, facilities).facilities.some(f => f.id === 'maruki-nakagawa'));
assert(searchPlaces('ゆめ', stops, facilities).facilities.length > 0);
const reference = searchPlaces('イシダ動物病院', stops, facilities).facilities;
assert.equal(reference.length, 1);
assert.equal(reference[0].properties.category, 'reference', 'Animal hospital must not be listed as a human hospital');
assert.equal(reference[0].id, 'osm-node-7037775362', 'Old reference links must remain valid');
assert(searchPlaces('2023年12月23日OPEN', stops, facilities).facilities.some(f => f.id === 'osm-way-1228233757'), 'Retain original name as a search alias');
assert(facilityIconMarkup('reference').startsWith('<svg'), 'Reference records need a non-medical marker');
assert(searchPlaces('前', stops, facilities).stops.length > 12, 'Search must retain results beyond the first page');
assert.deepEqual(searchPlaces('　 ', stops, facilities), { facilities: [], stops: [] });
assert.deepEqual(searchPlaces('存在しない試験地点12345', stops, facilities), { facilities: [], stops: [] });

// Reviewed services replace imported service labels only; original history and aliases stay intact.
const serviceFixtures = [
  ['reviewed-playground', '誠和児童遊園', 'playground', 'assisted_living', ['児童遊園']],
  ['reviewed-relief', '梅花園', 'social_facility', 'group_home', ['救護施設']],
  ['reviewed-support', '王司山田園', 'social_facility', 'assisted_living', ['障害者支援施設(施設入所支援)']],
  ['reviewed-empty', '照合済み施設', 'social_facility', 'group_home', []],
].map(([id, name, category, oldService, services]) => ({
  type: 'Feature', id, geometry: { type: 'Point', coordinates: [131, 34] },
  properties: {
    name, category, source_ids: [`fixture:${id}`], search_names: `${id} 別称保存`,
    registered_details: { service: [oldService], sources: [] },
    registry_review: { scope: 'welfare_register', services },
  },
}));
const unreviewedServiceFixture = {
  ...structuredClone(serviceFixtures[1]), id: 'unreviewed-relief',
  properties: { ...structuredClone(serviceFixtures[1].properties), name: '未確認施設' },
};
delete unreviewedServiceFixture.properties.registry_review;
const serviceHistoryBefore = structuredClone([...serviceFixtures, unreviewedServiceFixture]);
const matchingServiceIds = (query, fixtures = serviceFixtures) => searchPlaces(query, [], fixtures).facilities.map(f => f.id);
assert.deepEqual(matchingServiceIds('児童遊園'), ['reviewed-playground']);
assert.deepEqual(matchingServiceIds('救護施設'), ['reviewed-relief']);
assert.deepEqual(matchingServiceIds('施設入所支援'), ['reviewed-support']);
assert.deepEqual(matchingServiceIds('生活支援付き住居'), [], 'Imported residence labels must not match reviewed playground/support services');
assert.deepEqual(matchingServiceIds('グループホーム'), [], 'An empty or different reviewed service list must not fall back to imported services');
assert.deepEqual(matchingServiceIds('グループホーム', [...serviceFixtures, unreviewedServiceFixture]), ['unreviewed-relief'], 'Unreviewed facilities retain imported service search');
assert.deepEqual(matchingServiceIds('別称保存'), serviceFixtures.map(f => f.id), 'Existing aliases remain searchable');
assert.deepEqual([...serviceFixtures, unreviewedServiceFixture], serviceHistoryBefore, 'Search must not alter registered history, aliases or reviews');

const allPlaces = [
  ...facilities.map(f => ({ kind: 'facility', id: String(f.id) })),
  ...stops.map(f => ({ kind: 'national', id: String(f.id) })),
  ...municipal.map(f => ({ kind: 'municipal', id: String(f.id) })),
  ...read('walking-onoda.json').pilot_stops.map(s => ({ kind: 'pilot', id: s.id })),
];
for (const place of allPlaces) {
  const url = new URL(placeLink('https://example.org/subdir/?v=old#previous', place));
  assert.equal(url.pathname, '/subdir/');
  assert.equal(url.search, '');
  assert.deepEqual(readPlaceLink(url.hash), place);
}
let walkingLinks = 0;
for (const stop of read('walking-onoda.json').pilot_stops) {
  for (const minutes of [5, 10]) for (const speed of [3, 4]) {
    const place = { kind: 'pilot', id: stop.id, walking: { minutes, speed } };
    const url = new URL(placeLink('https://example.org/subdir/?v=old#previous', place));
    assert.equal(url.pathname, '/subdir/');
    assert.equal(url.search, '');
    const params = new URLSearchParams(url.hash.slice(1));
    assert.equal(params.get('minutes'), String(minutes));
    assert.equal(params.get('speed'), String(speed));
    assert.deepEqual(readPlaceLink(url.hash), place, 'The recipient must get the same stop, minutes and speed');
    walkingLinks++;
  }
}
const pilotHash = '#kind=pilot&id=node%2F5127585172';
for (const hash of ['#kind=municipal&id=hikari:1_01&minutes=20', '#kind=municipal&id=iwakuni:1_01&speed=4', '#kind=national&id=hikari:1_01', '#kind=municipal&id=mlit-p11-22-35:1', '#kind=municipal&id=hikari:../bad']) assert.equal(readPlaceLink(hash), null, hash);
for (const invalidConditions of [
  'minutes=5', 'speed=3', 'minutes=&speed=3', 'minutes=5&speed=',
  'minutes=0&speed=3', 'minutes=15&speed=3', 'minutes=5.0&speed=3',
  'minutes=5&speed=0', 'minutes=5&speed=5', 'minutes=5&speed=3.0',
  'minutes=NaN&speed=3', 'minutes=5&speed=Infinity',
  'minutes=5&minutes=10&speed=3', 'minutes=5&speed=3&speed=4',
]) assert.equal(readPlaceLink(`${pilotHash}&${invalidConditions}`), null, invalidConditions);
assert.deepEqual(readPlaceLink(pilotHash), { kind: 'pilot', id: 'node/5127585172' }, 'Old pilot links remain valid without conditions');
assert.deepEqual(readPlaceLink('#kind=facility&id=sunpark&minutes=5&speed=3'), { kind: 'facility', id: 'sunpark' }, 'A facility link must not imply a walking origin');
assert.equal(readPlaceLink('#kind=national&id=mlit-p11-22-35%3A1&minutes=5&speed=3'), null, 'National walks use the fixed baked speed, not the pilot speed');
let nationalWalkingLinks = 0;
for (const stop of stops) for (const minutes of [5, 10, 15]) {
  const place = { kind: 'national', id: String(stop.id), minutes };
  assert.deepEqual(readPlaceLink(new URL(placeLink('https://example.org/subdir/', place)).hash), place);
  nationalWalkingLinks++;
}
for (const conditions of ['minutes=0', 'minutes=20', 'minutes=5.0', 'minutes=', 'minutes=NaN', 'minutes=5&minutes=10', 'speed=4', 'minutes=15&speed=4']) {
  assert.equal(readPlaceLink(`#kind=national&id=mlit-p11-22-35%3A1&${conditions}`), null, conditions);
  assert.equal(readPlaceLink(`#kind=municipal&id=hikari%3A4_02&${conditions}`), null, conditions);
  assert.equal(readPlaceLink(`#kind=boarding&id=node%2F123&${conditions}`), null, conditions);
}
for (const point of [{ kind: 'municipal', id: 'hikari:4_02' }, { kind: 'boarding', id: 'node/123' }]) {
  for (const minutes of [5, 10, 15]) {
    const place = { ...point, minutes };
    assert.deepEqual(readPlaceLink(new URL(placeLink('https://example.org/', place)).hash), place);
  }
}
for (const invalid of [
  '', '#walking', '#kind=unknown&id=sunpark', '#kind=facility&id=../secret',
  '#kind=facility&id=%3Cscript%3E', '#kind=national&id=node%2F5127585172',
  '#kind=pilot&id=mlit-p11-22-35%3A1', '#kind=facility&id=sunpark&id=other',
  '#kind=facility&kind=pilot&id=sunpark', '#kind=facility&id='+ 'x'.repeat(513),
]) assert.equal(readPlaceLink(invalid), null, invalid);
console.log(`Place tools: kana/width/multiple-word search, untruncated results, ${allPlaces.length} existing links, ${walkingLinks} pilot links, ${nationalWalkingLinks} national time links and invalid links passed.`);

for (const category of SHOPPING_CATEGORIES) assert(facilityIconMarkup(category.id).startsWith('<svg'));
for (const category of ['cafe','park','dentist','childcare','school','social_facility']) {
  const name=SHOPPING_CATEGORIES.find(c=>c.id===category).name;
  assert(searchPlaces(name,[],facilities).facilities.some(f=>f.properties.category===category));
}
assert.equal(phoneHref('＋８１（８３）１２３－４５６７'),'tel:+81831234567');
assert.equal(phoneHref('083-123-4567'),'tel:0831234567');
for(const bad of ['*21*123456789#','tel:0831234567','javascript:alert(1)','123','1234567890123456','0831234567 ext 12','0831234567;0832345678','<script>']) assert.equal(phoneHref(bad),null);
assert.deepEqual(openingHours('24/7'),{text:'24時間・年中無休',raw:false});
assert.deepEqual(openingHours('Mo-Fr 09:00-17:00; Sa,Su off'),{text:'月〜金 09:00〜17:00 ／ 土・日 休み',raw:false});
assert.equal(openingHours('Mo-Su 18:00-02:00').text,'月〜日 18:00〜翌日02:00');
assert.equal(openingHours('Mo-Su 10:00-24:00').text,'月〜日 10:00〜24:00');
for(const value of ['Mo-Fr 09:00-17:00; PH off','Mo-Fr 09:00-17:00; unknown','Mo 25:00-26:00','sunrise-sunset','Mo 09:00-17:00 "reservation"','']) assert.deepEqual(openingHours(value),{text:value,raw:true},'Never discard unfamiliar date/holiday/exception rules');
assert.equal(detailText('cuisine','ramen;unknown'),'ラーメン・unknown');
assert.equal(detailText('wheelchair','limited'),'一部利用可能の登録');
console.log('Expanded categories, registered details, safe phone actions and lossless hours display passed.');
