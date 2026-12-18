import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';
import { nationalCatalog, nationalCatchmentId } from '../src/stopCatalog.ts';
import { choiceText } from '../src/stopChoiceModel.ts';
import { fukugaService } from '../src/fukugaService.ts';

const stops = nationalCatalog(JSON.parse(readFileSync('public/data/review-national.geojson', 'utf8'))).features;
const get = n => stops.find(s => s.id === 'mlit-p11-22-35:' + n);
const solo = [27, 28, 29, 31, 33, 35, 36, 37, 38, 39, 40, 42, 46, 49, 50];
const shared = [43, 44, 45, 47, 48];
for (const [expected, ids] of [['only', solo], ['shared', shared]]) {
  assert.deepEqual(stops.filter(s => fukugaService(s) === expected).map(s => s.properties.source_row), ids);
}
const server = await createServer({
  server: { middlewareMode: true, watch: null, hmr: false },
  appType: 'custom', optimizeDeps: { noDiscovery: true }
});
try {
  const { default: Guide } = await server.ssrLoadModule('/src/RegionalTimetable.tsx');
  const render = n => renderToStaticMarkup(React.createElement(Guide, { stop: get(n) }));
  for (const n of [...solo, ...shared]) {
    const text = render(n);
    assert.match(choiceText(get(n)).originLabel, /2022年度の運行者欄 防長交通.*ふくすけ定期便/);
    assert.equal(get(n).properties.operator, '防長交通（株）');
    assert.equal(text.split('cyoueibasunituite-2/').length, 2, 'one town timetable link');
    assert.match(text, /平日の朝と夜/);
    assert.match(text, /town\.abu\.lg\.jp\/12346\//);
    assert.match(text, /202603191301073829\.pdf#page=3/);
    assert.equal(text.includes('bochobus.co.jp/pages/65/'), shared.includes(n));
    assert.equal(text.includes('transfer-cloud.navitime.biz/bochobus'), shared.includes(n) && n !== 45);
  }
  assert.match(render(37), /福賀診療所に行くには/);
  assert.match(render(45), /斎藤医院は閉院/);
  assert.match(render(44), /奈古の診療所/);
  assert.doesNotMatch(render(2630), /ふくすけ/); // unrelated stop also called 福田
  assert.match(render(19), /防長交通で「惣郷」/);
  assert.doesNotMatch(render(19), /運行終了のお知らせ/);
  for (const n of [1476, 1529, 2112]) assert.match(render(n), /6sanden\.pdf/);
  for (const n of [1477, 1478, 1479]) assert.doesNotMatch(render(n), /6sanden\.pdf/);
  const { default: OriginNotice } = await server.ssrLoadModule('/src/ReviewedOrigins.tsx');
  const note = n => renderToStaticMarkup(React.createElement(OriginNotice, {
    nationalId: get(n).id, road: nationalCatchmentId(get(n)), name: get(n).properties.name, stops, onSelect: () => {},
  }));
  for (const [n, road] of [[230, '131.40382_34.40861'], [231, '131.40394_34.4086']]) {
    assert.equal(nationalCatchmentId(get(n)), road);
    const html = note(n);
    assert.match(html, /萩循環まぁーるバスは店舗前に停まります/);
    assert.match(html, /h64591\.html/);
    assert.match(html, /国道沿いからの試算/);
    assert.equal(html.includes('廃止されました'), n === 231);
  }
  assert.doesNotMatch(note(229), /アトラス萩/);
  console.log('OK: town routes (15 sole, 5 shared), unrelated stops, Hagi relocation and Mine timetable');
} finally {
  await server.close();
}
