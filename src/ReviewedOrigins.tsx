import { useMemo } from 'react';
import type { BusFeature } from './types';
import { reviewedOrigins } from './reviewedOriginMatch';

export default function ReviewedOrigins({ stops, road, name, onSelect, nationalId }: {
  nationalId: string; stops: BusFeature[]; road: string; name: string; onSelect: (id: string) => void;
}) {
  const options = useMemo(() => reviewedOrigins(stops, road, name, nationalId), [stops, road, name, nationalId]);
  if (nationalId === 'mlit-p11-22-35:230' || nationalId === 'mlit-p11-22-35:231') {
    const moved = nationalId === 'mlit-p11-22-35:231';
    return <section className="regional-guide">
      <h3>萩循環まぁーるバスは店舗前に停まります</h3>
      <p>{moved ? '国道沿いの「アトラス萩店前」は2025年5月19日に廃止されました。' : 'この印は、国の資料に載る防長交通の「アトラス萩店」です。'}
        ここでの徒歩時間は国道沿いからの試算です。歩道と店へ向かう道が地図上でつながっておらず、遠回りになる場合があります。</p>
      <a href="https://www.city.hagi.lg.jp/soshiki/49/h64591.html" target="_blank" rel="noopener noreferrer">萩市の移設案内と位置図 ↗</a>
      <a href="https://www.city.hagi.lg.jp/soshiki/49/1658.html" target="_blank" rel="noopener noreferrer">萩循環まぁーるバスの時刻表（西回り W40・東回り E46）↗</a>
    </section>;
  }
  if (nationalId === 'mlit-p11-22-35:24') return <section className="regional-guide">
    <h3>「うおなの郷」で時刻をご確認ください</h3>
    <p>国の資料の位置は移転前のものです。阿武町の奈古〜宇田郷地区の時刻表には「うおなの郷」と載っています。現在の位置からの徒歩時間は未確認です。</p>
    <a href="https://www.town.abu.lg.jp/guide/cyoueibasunituite-2/" target="_blank" rel="noopener noreferrer">阿武町の時刻表で「うおなの郷」を見る ↗</a>
  </section>;
  if (['1348','1400','1408','1449','2093','2473','3636'].includes(nationalId.split(':')[1]))
    return <p className="helper-text">国の資料に残る以前の路線です。この場所で今も乗り降りできるとは限りません。「時刻表を確認」から現在の交通手段をお確かめください。</p>;
  if (!options.length) return null;
  if (options[0].properties.boarding_guide?.evidence !== 'reviewed-walk-origin') {
    const reference = options[0].properties.boarding_guide?.evidence === 'reference-position';
    const held = reference || options.some(s => s.properties.boarding_guide?.roadside_review?.status === 'hold');
    return <section aria-label="同じバス停の別の位置" className="regional-guide alternative-origins">
      <h3>「{name}」の別の位置を見る</h3>
      <p>{held ? '乗り降りする道路の側は未確認です。参考位置としてご覧ください。' : '利用する便の方面に合わせてお選びください。'}この位置からの道順や、横断できる場所を示すものではありません。</p>
      {reference && <p>豊北のブルーライン交通です。東側は建物脇の通路の幅、西側は歩道までの通り方が未確認です。</p>}
      {options.map(s => {
        const label = s.properties.boarding_guide!.summary;
        const short = label.split('（')[0];
        return <button key={s.id} type="button" onClick={() => onSelect(String(s.id))}>
          {reference ? label : (label.length > 52 && short.includes('方面') ? short : label) + (held ? 'の参考位置' : 'の位置')}を開く <span aria-hidden="true">→</span>
        </button>;
      })}
    </section>;
  }
  return <section aria-label="同じバス停の別の位置" className="regional-guide alternative-origins">
    <h3>降りる場所から調べる</h3>
    <p>「{name}」で降りる位置は、バス会社や行き先によって変わることがあります。利用する便に合う場合に選んでください。</p>
    {options.map(s => <button key={s.id} type="button" onClick={() => onSelect(String(s.id))}>
      {s.properties.boarding_guide!.summary}{!s.properties.boarding_guide!.summary.includes('方面') && '方面'}の降車位置から調べる <span aria-hidden="true">→</span>
    </button>)}
    <p>地図上で確認した位置です。実際の標柱や横断場所は現地でご確認ください。</p>
  </section>;
}
