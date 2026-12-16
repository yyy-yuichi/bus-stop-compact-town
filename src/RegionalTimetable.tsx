import { useEffect, useRef, useState } from 'react';
import guides from './data/regional-timetables.json';
import areas from './data/stop-municipalities.json';
import type { BusFeature } from './types';

// This module, including the stop-to-city lookup, is fetched only on request.
export default function RegionalTimetable({ stop }: { stop: BusFeature }) {
  const area = (areas as Record<string, string>)[String(stop.id)];
  const [selected, select] = useState(area || '');
  const guide = guides.find(row => row.city === selected);
  const boarding = stop.properties.boarding_guide;
  const specific = boarding?.guide_url?.startsWith('https://transfer-cloud.navitime.biz/bochobus/courses?busstop=')
    ? boarding.guide_url : undefined;
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus({ preventScroll: true }); }, []);
  return <section className="regional-guide" aria-labelledby="regional-guide-title">
    <h3 id="regional-guide-title" ref={heading} tabIndex={-1}>行きと帰りの時刻を調べる</h3>
    <p>運行日と行き先を、バス会社や市町のページでご確認ください。別のタブで開きます。</p>
    {specific && <a href={specific} target="_blank" rel="noopener noreferrer">防長交通・{boarding?.stop_name || stop.properties.name}の時刻表と乗り場 ↗</a>}
    <label>地域の時刻表・路線案内
      <select value={selected} onChange={e => select(e.currentTarget.value)}>
        {!area && <option value="">市町を選択</option>}
        {guides.map(g => <option key={g.city} value={g.city}>{g.city}</option>)}
      </select>
    </label>
    {guide && <div aria-live="polite">
      <a target="_blank" rel="noopener noreferrer" href={guide.url}>{guide.main} ↗</a>
      <a target="_blank" rel="noopener noreferrer" href={guide.more}>{guide.other} ↗</a>
      <p>{guide.note}</p>
    </div>}
    <p>すべての路線が載っているとは限りません。市町を変えても地図で選んだ場所は変わりません。</p>
  </section>;
}
