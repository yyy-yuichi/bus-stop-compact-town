import { useMemo } from 'react';
import type { BusFeature } from './types';
import { reviewedOrigins } from './reviewedOriginMatch';

export default function ReviewedOrigins({ stops, road, name, onSelect }: {
  stops: BusFeature[]; road: string; name: string; onSelect: (id: string) => void;
}) {
  const options = useMemo(() => reviewedOrigins(stops, road, name), [stops, road, name]);
  if (!options.length) return null;
  return <section aria-label="同じバス停の別の位置" className="regional-guide alternative-origins">
    <h3>降りる場所から調べる</h3>
    <p>「{name}」で降りる位置は、バス会社や行き先によって変わることがあります。利用する便に合う場合に選んでください。</p>
    {options.map(s => <button key={s.id} type="button" onClick={() => onSelect(String(s.id))}>
      {s.properties.boarding_guide!.summary}{!s.properties.boarding_guide!.summary.includes('方面') && '方面'}の降車位置から調べる <span aria-hidden="true">→</span>
    </button>)}
    <p>地図上で確認した位置です。実際の標柱や横断場所は現地でご確認ください。</p>
  </section>;
}
