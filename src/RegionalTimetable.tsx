import { useEffect, useRef, useState } from 'react';
import { LocalTravelNotes } from './LocalTravelNotes';
import { fukugaService } from './fukugaService';
import guides from './data/regional-timetables.json';
import areas from './data/stop-municipalities.json';
import type { BusFeature } from './types';

// Names only from the current timetables, never the times of the archived GTFS.
const groups = [
  ['和木町役場 和木駅 和木郵便局 コミュニティセンター 大和橋 山口銀行前 こども園 宮ノ下 蜂ヶ峯公園入口 つつじヶ丘団地 蜂ヶ峯団地 わきあいあい苑 蜂ヶ峯総合公園 坂根入口 瀬田分館 旭ヶ丘入口 道海公園入口 大谷 あけぼの橋',
   '三井化学体育館前 和木駅 和木郵便局 コミュニティセンター 大和橋 山口銀行前 こども園 和木町役場 宮ノ下 緑ヶ丘団地 宗永寺 関ヶ浜浄水場'],
  ['和木駅 和木郵便局 コミュニティセンター 大和橋 蜂ヶ峯公園入口 つつじヶ丘団地 蜂ヶ峯団地 わきあいあい苑 蜂ヶ峯総合公園 道海公園入口 大谷 旭ヶ丘入口 瀬田分館 坂根入口 宮ノ下 和木町役場 あけぼの橋',
   '和木駅 あけぼの橋 山口銀行前 和木町役場 大和橋 緑ヶ丘団地 宗永寺 関ヶ浜浄水場 コミュニティセンター 和木郵便局'],
];
function WakiGuide({ name }: { name?: string }) {
  return <div className="waki-timetable">
    <p>あいあいバス{name && '「' + name + '」'}・2026年5月改正<br />便によって通らない停留所があります。行きと帰りを別々にご確認ください。</p>
    {groups.map((lists, i) => {
      const labels = ['蜂ヶ峯・瀬田・大谷', '関ヶ浜'].filter((_, j) => !name || lists[j].split(' ').includes(name));
      const day = i ? '土日祝' : '平日';
      return <a key={day} target="_blank" rel="noopener noreferrer"
        href={`https://www.town.waki.lg.jp/uploaded/life/9919_${i ? 39610 : 39609}_misc.pdf`}>
        {day}の時刻表（PDF）↗<br />{labels.length ? labels.join(' ／ ') + '方面の欄' : 'この停留所の記載はありません'}
      </a>;
    })}
  </div>;
}

// This module, including the stop-to-city lookup, is fetched only on request.
export default function RegionalTimetable({ stop }: { stop: BusFeature }) {
  const area = (areas as Record<string, string>)[String(stop.id)];
  const [selected, select] = useState(area || '');
  const guide = guides.find(row => row.city === selected);
  const fukuga = fukugaService(stop);
  const showFukuga = area === selected && selected === '阿武町' && !!fukuga;
  const boarding = stop.properties.boarding_guide;
  const specific = boarding?.guide_url?.startsWith('https://transfer-cloud.navitime.biz/bochobus/courses?busstop=')
    ? boarding.guide_url : undefined;
  const operator = stop.properties.operator;
  const local = area === selected && stop.properties.source_kind === 'national';
  const iwami = local && operator?.startsWith('石見交通');
  const nijo = stop.properties.routes?.some(r => r.includes('二条線'));
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus({ preventScroll: true }); }, []);
  return <section className="regional-guide" aria-labelledby="regional-guide-title">
    <h3 id="regional-guide-title" ref={heading} tabIndex={-1}>行きと帰りの時刻を調べる</h3>
    <p>運行日と行き先を、バス会社や市町のページでご確認ください。別のタブで開きます。</p>
    {specific && fukuga !== 'only' && <a href={specific} target="_blank" rel="noopener noreferrer">防長交通・{boarding?.stop_name || stop.properties.name}の時刻表と乗り場 ↗</a>}
    <label>地域の時刻表・路線案内
      <select value={selected} onChange={e => select(e.currentTarget.value)}>
        {!area && <option value="">市町を選択</option>}
        {guides.map(g => <option key={g.city} value={g.city}>{g.city}</option>)}
      </select>
    </label>
    {guide && <div aria-live="polite">
      {showFukuga && <>
        <p>福賀・宇生賀方面は2026年4月に防長交通から町の「ふくすけ定期便」に変わりました。平日の朝と夜に運行します。乗り場と時刻を町の表でご確認ください。</p>
        <a href={guide.url} target="_blank" rel="noopener noreferrer">阿武町・ふくすけ定期便と町営バスの時刻表 ↗</a>
        <a href="https://www.town.abu.lg.jp/12346/" target="_blank" rel="noopener noreferrer">昼間の移動には、福賀地区の予約制交通の利用条件を確認 ↗</a>
        <a href="https://www.bochobus.co.jp/files/libs/8434/202603191301073829.pdf#page=3" target="_blank" rel="noopener noreferrer">防長交通・福賀方面の運行終了のお知らせ（PDF）↗</a>
      </>}
      {area === selected && <LocalTravelNotes id={String(stop.id)} area={area} name={stop.properties.name ?? ''}
        alreadyShown={showFukuga ? guide.url : undefined} />}
      {iwami && <><p>益田市の「石見交通株式会社 トップページ」から{nijo
        ? '「二条線」をお選びください。臨時ダイヤの案内があります。'
        : '「小浜江崎線」をお選びください。'}運行日と停車する便をご確認ください。</p>
        <a href="https://www.city.masuda.lg.jp/kurashi_tetsuzuki/kokyokotsu_chushajo/kokyokotsu/4632.html" target="_blank" rel="noopener noreferrer">石見交通の時刻表へ（益田市の案内経由）↗</a></>}
      {local && operator?.startsWith('中国ジェイアール') && stop.properties.routes?.some(r => /防長線|秋吉線/.test(r)) &&
        <a href="https://chugoku-jrbus.co.jp/general/yamaguchi/" target="_blank" rel="noopener noreferrer">JRバス中国・防長線と秋吉線の時刻表 ↗</a>}
      {local && fukuga !== 'only' && !['mlit-p11-22-35:24', 'mlit-p11-22-35:23', 'mlit-p11-22-35:45'].includes(String(stop.id)) && operator?.startsWith('防長交通') &&
        <a href="https://transfer-cloud.navitime.biz/bochobus?feature=timetable" target="_blank" rel="noopener noreferrer">{showFukuga && '福賀方面以外の便　'}防長交通で「{stop.properties.name}」の時刻を調べる ↗</a>}
      {selected === '上関町' && <>
        <a href="https://www.town.kaminoseki.lg.jp/wp-content/uploads/2025/09/080401kaiseiheizitu1.pdf" target="_blank" rel="noopener noreferrer">町営バス・平日（PDF）↗</a>
        <a href="https://www.town.kaminoseki.lg.jp/wp-content/uploads/2025/09/080401kaiseidoniti1.pdf" target="_blank" rel="noopener noreferrer">町営バス・土日祝（PDF）↗</a>
      </>}
      {selected === '和木町' && <WakiGuide name={area === selected ? stop.properties.name : undefined} />}
      {area === selected && stop.properties.source_stop_id?.startsWith('M') && stop.properties.source_namespace === 'sentetsu' &&
        <><a href="https://www.sentetsu.jp/wp-content/uploads/2025/09/071001anmonaito-w.pdf" target="_blank" rel="noopener noreferrer">あんもないと号・平日（PDF）↗</a>
        <a href="https://www.sentetsu.jp/wp-content/uploads/2026/07/070401anmonaito-h.pdf" target="_blank" rel="noopener noreferrer">あんもないと号・土日祝（PDF）↗</a></>}
      {!showFukuga && <a target="_blank" rel="noopener noreferrer" href={guide.url}>{guide.main} ↗</a>}
      {(!showFukuga || fukuga === 'shared') &&
        <a target="_blank" rel="noopener noreferrer" href={guide.more}>{guide.other} ↗</a>}
      {!showFukuga && <p>{guide.note}</p>}
    </div>}
    <p>すべての路線が載っているとは限りません。市町を変えても地図で選んだ場所は変わりません。</p>
  </section>;
}
