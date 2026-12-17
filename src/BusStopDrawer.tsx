import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type { BusFeature } from './types';
import MapIcon from './MapIcon';
import SharePlace from './SharePlace';
import type { BakedWalkingMinutes, WalkingConditions } from './placeLink';
import { boardingTitle } from './boardingGuide';
import { StopChoiceButton } from './StopSelection';
import { choiceText } from './stopChoiceModel';
import { FacilityListJumpSlot } from './FacilityListJump';

const presentation = import.meta.env.VITE_PRESENTATION_RELEASE === '1';

const RegionalTimetable = lazy(() => import('./RegionalTimetable').catch(() => ({
  default: () => <p role="alert">時刻表の案内を読み込めませんでした。通信を確認してページを再読み込みしてください。</p>
})));

interface BusStopDrawerProps {
  stop: BusFeature;
  onClose: () => void;
  hidden: boolean;
  onNational: () => void;
  walkingConditions: WalkingConditions;
  bakedMinutes: BakedWalkingMinutes;
  children?: ReactNode;
}

export default function BusStopDrawer({ stop, onClose, hidden, onNational, walkingConditions, bakedMinutes, children }: BusStopDrawerProps) {
  const drawerRef = useRef<HTMLElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const [jumpSlot, setJumpSlot] = useState<HTMLDivElement | null>(null);
  const [timetable, setTimetable] = useState('');
  const name = boardingTitle(stop);
  const id = String(stop.id || stop.properties?.['@id']);
  const open = timetable === id;
  const national = stop.properties.source_kind === 'national';
  const municipal = stop.properties.source_kind === 'municipal';
  const boarding = stop.properties.source_kind === 'boarding-study';

  useEffect(() => {
    if (hidden) return;
    const previousFocus = document.activeElement;
    const drawer = drawerRef.current;
    closeRef.current?.focus({ preventScroll: true });
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      if (drawer?.contains(document.activeElement) || document.activeElement === document.body) {
        const target = previousFocus instanceof HTMLElement && previousFocus.isConnected ? previousFocus : document.getElementById('place-search');
        target?.focus({ preventScroll: true });
      }
    };
  }, [onClose, hidden]);

  useEffect(() => {
    setTimetable('');
    drawerRef.current?.querySelector('.detail-body')?.scrollTo(0, 0);
  }, [id]);

  return <aside ref={drawerRef} hidden={hidden} role="dialog" aria-labelledby="bus-drawer-title"
    className="detail-drawer bus-stop-drawer">
    <header className="detail-header">
      <div className="min-w-0">
        <p className="detail-eyebrow"><span className={`stop-symbol${municipal ? ' municipal-symbol' : ''}`}><MapIcon name="bus" /></span>{municipal ? `${stop.properties.city}の停留所` : stop.properties.boarding_guide?.evidence === 'reference-position' ? '停留所の参考位置' : boarding ? 'バス停の乗り場' : presentation || national ? 'バス停' : 'バス停 · 徒歩圏試作'}
          {(national || municipal || boarding) && <button type="button" className="timetable-toggle"
            aria-controls="regional-timetable" aria-expanded={open} onClick={() => {
              setTimetable(open ? '' : id);
              drawerRef.current?.querySelector('.detail-body')?.scrollTo(0, 0);
            }}>{open ? '時刻表を閉じる' : '時刻表を確認'}</button>}
        </p>
        <h2 id="bus-drawer-title">{name}</h2>
        {national && <p className="detail-stop-origin">{choiceText(stop).originLabel}</p>}
      </div>
      <div className="flex shrink-0 items-start gap-1">
        {stop.properties.boarding_walk && <div className="facility-list-jump-slot empty:hidden" ref={setJumpSlot} />}
        <button ref={closeRef} onClick={onClose} aria-label="バス停の詳細を閉じる"
          className="icon-button">
          <MapIcon name="close" />
        </button>
      </div>
    </header>
    {!presentation && !national && !municipal && !boarding && <button className="drawer-return" onClick={onNational}>← 県全体のバス停に戻る</button>}
    <div className="detail-body">
      <div id="regional-timetable" hidden={!open}>
        {open && <Suspense fallback={<p role="status">地域の案内を読み込んでいます…</p>}>
          <RegionalTimetable key={id} stop={stop} />
        </Suspense>}
      </div>
      <StopChoiceButton stop={stop} />
      <FacilityListJumpSlot.Provider value={jumpSlot}>{children}</FacilityListJumpSlot.Provider>
      <SharePlace place={municipal ? { kind: 'municipal', id, ...(stop.properties.boarding_walk ? { minutes: bakedMinutes } : {}) } : boarding ? { kind: 'boarding', id, ...(stop.properties.boarding_walk ? { minutes: bakedMinutes } : {}) } : national ? { kind: 'national', id, minutes: bakedMinutes } : { kind: 'pilot', id, walking: walkingConditions }} />
      <a className="detail-about-link" href={`${import.meta.env.BASE_URL}about.html#sources`}>使い方・出典を見る ↗</a>
    </div>
  </aside>;
}
