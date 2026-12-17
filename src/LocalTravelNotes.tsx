import links from './data/stop-timetable-guides.json';

const medical = (id: string, kind: number) =>
  'https://www.iryou.teikyouseido.mhlw.go.jp/znk-web/juminkanja/S2430/initialize?kikanCd=' + id + '&kikanKbn=' + kind + '&prefCd=35';
const at = (id: number) => new URL('#kind=national&id=mlit-p11-22-35%3A' + id + '&minutes=15', location.href).href;
const tab = { target: '_blank', rel: 'noopener noreferrer' };

// Only loaded with RegionalTimetable. Each stop guide is keyed to the original ID, never by name.
export function LocalTravelNotes({ id, area, name }: { id: string; area: string; name: string }) {
  const route = id.startsWith('mlit-p11-22-35:') && links.find(x => x.ids.includes(Number(id.split(':')[1])));
  if (route) return <div className="stop-specific-timetable">
    <a href={route.url} {...tab}>{route.label} ↗</a>
    <p>{route.note}</p>
  </div>;
  if (area === '上関町') return <details>
    <summary className="min-h-11 cursor-pointer py-3 underline underline-offset-2">食料品の買い物に行くには</summary>
    <p>町内では、道の駅の直売所や食料品店を探せます。スーパーへ行く場合は、上関から「イオンタウン平生」を通る便があります。通らない便もありますので、帰りの時刻もご確認ください。</p>
    <a href="https://www.bochobus.co.jp/files/libs/8593/202609180944524750.pdf#page=4" {...tab}>防長バス・上関と柳井駅前を結ぶ便（PDF）↗</a>
    <a href={at(4180)} {...tab}>平生町の「イオンタウン平生」からマックスバリュ平生東店の近くの道までを調べる ↗</a>
    <a href={at(4414)} {...tab}>町内の「道の駅上関海峡」から直売所や食料品店を探す ↗</a>
    <a href={at(4413)} {...tab}>町内の「天神前」から物産センターを探す ↗</a>
  </details>;
  if (area !== '阿武町') return null;
  if (['福賀小前', '宇田地', '福田'].includes(name)) return <details>
    <summary className="min-h-11 cursor-pointer py-3 underline underline-offset-2">福賀診療所に行くには</summary>
    <p>平日朝夕の「ふくすけ定期便」と予約が必要な便があります。町の案内では、定期便の乗車場所は以前の町営バス福賀線と同じです。</p>
    <a href="https://www.town.abu.lg.jp/wp/wp-content/uploads/2026/01/6871fb81eb8d1e829e5665df31992d42.pdf#page=13" {...tab}>阿武町・定期便の乗車場所（PDF）↗</a>
    <p>診療所の案内では「福賀小学校前」から徒歩1分です。地図の計算とは別の案内です。現在の運行日と停留所は町の時刻表でご確認ください。</p>
    <a href={medical('2356404950', 2)} {...tab}>医療情報ネット・福賀診療所 ↗</a>
  </details>;
  if (!['奈古駅前','奈古本町','町民センター前','道の駅阿武町'].includes(name)) return null;
  return <details>
    <summary className="min-h-11 cursor-pointer py-3 underline underline-offset-2">奈古の診療所・歯科・薬局への行き方</summary>
    <p>次の時間は医療情報ネットに掲載されたJR奈古駅からの目安です。地図で選んだバス停からの計算とは異なります。</p>
    <a href={medical('3356402520', 3)} {...tab}>和田歯科医院・駅から徒歩2分 ↗</a>
    <a href={medical('2356420530', 2)} {...tab}>あぶ診療所・駅から徒歩3分 ↗</a>
    <p>あぶ診療所は2026年10月に奈古2858-1の健康福祉センター（Abloom）1階へ移りました。移転時の案内では徒歩の方は国道側の正面入口も使えます。現在の案内を現地でお確かめください。</p>
    <a href="https://abutown-musen00.blogspot.com/2026/10/30.html" {...tab}>移転時の入口の案内 ↗</a>
    <a href="https://www.town.abu.lg.jp/wp/wp-content/uploads/2026/10/df5eb718604ee2d735e061ea704d554d.pdf#page=24" {...tab}>町の広報・役場と診療所の配置図（PDF下段）↗</a>
    <a href={medical('753', 5)} {...tab}>くぼた薬局・駅または「本町」バス停から徒歩5分 ↗</a>
  </details>;
}
