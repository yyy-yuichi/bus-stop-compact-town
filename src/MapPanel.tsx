import { FACILITY_GROUPS, facilityCategory } from './facilityCatalog';
import { useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { BusFeature, ShoppingFeature } from './types';
import { SHOPPING_CATEGORIES, categoryOf } from './shoppingData';
import type { ShoppingCategory } from './shoppingData';
import MapIcon from './MapIcon';
import FacilityIcon from './FacilityIcon';
import { facilitySearchEntry, facilitySearchIndex, hasMunicipality, searchFacilities, searchStops, stopSearchIndex, stopSearchRows } from './placeSearch';
import type { FacilitySearchEntry, StopTextCache } from './placeSearch';
import { choiceText, stopId } from './stopChoiceModel';

const presentation = import.meta.env.VITE_PRESENTATION_RELEASE === '1';

interface Props {
  stops: BusFeature[];
  facilities: ShoppingFeature[];
  searchEntries: FacilitySearchEntry[] | null;
  categories: ShoppingCategory[];
  onCategories: (categories: ShoppingCategory[]) => void;
  onStop: (id: string) => void;
  locatedStop?: BusFeature;
  onOpenStop: (id: string) => void;
  onFacility: (id: string) => void;
  onExactMatch?: (id: string) => void;
  mode: 'national' | 'pilot';
  onMode: () => void;
  busy: boolean;
  onQueryChange?: () => void;
  shoppingError: boolean;
  shoppingLoading: boolean;
  retryShopping: () => void;
  selection: string;
  onReturnSearch: () => void;
  municipalFailed: boolean;
  retryMunicipal: () => void;
}
// Build in small idle slices. A search always gets the entire current catalog,
// including when idle callbacks are unavailable or a query arrives early.
function createStopIndex(stops: BusFeature[], cache: StopTextCache) {
  const boarding = stops.some(stop => !!stop.properties.boarding_guide);
  const entries: ReturnType<typeof stopSearchIndex> = [];
  function append(length: number) {
    const batch = stops.slice(entries.length, entries.length + length);
    for (const item of stopSearchIndex(batch, boarding, cache)) entries.push(item);
  }
  return {
    warm() {
      if (typeof requestIdleCallback !== 'function' || entries.length === stops.length) return;
      // Even a busy map may have very few idle slots. On timeout, prepare
      // one short slice rather than leaving the entire catalog for the first query.
      const options = { timeout: 40 };
      let handle = requestIdleCallback(function fill(deadline) {
        const start = performance.now();
        while (entries.length < stops.length && (deadline.didTimeout || deadline.timeRemaining() > 1) && performance.now() - start < 4) append(64);
        if (entries.length < stops.length) handle = requestIdleCallback(fill, options);
      }, options);
      return () => cancelIdleCallback(handle);
    },
    all() {
      if (entries.length < stops.length) append(stops.length);
      return entries;
    },
  };
}

export default function MapPanel({ stops, facilities, searchEntries, categories, onCategories, onStop, locatedStop, onOpenStop, onFacility, onExactMatch, mode, onMode, busy, onQueryChange, shoppingError, shoppingLoading, retryShopping, selection, onReturnSearch, municipalFailed, retryMunicipal }: Props) {
  const [expanded, setExpanded] = useState(false);
  const [optionsVisited, setOptionsVisited] = useState(false);
  const [query, setQuery] = useState('');
  const [composing, setComposing] = useState(false);
  const [resultsOpen, setResultsOpen] = useState(true);
  // Render the input immediately. Coalesce only the very broad, first-character IME preview.
  // A commit or plain typing bypasses the preview timer, even after a long pause.
  const [preview, setPreview] = useState('');
  const singlePreedit = composing && Array.from(query.trim()).length === 1;
  useEffect(() => {
    if (!singlePreedit || !resultsOpen) return;
    const timer = window.setTimeout(() => setPreview(query), 120);
    return () => clearTimeout(timer);
  }, [query, singlePreedit, resultsOpen]);
  const resultQuery = useDeferredValue(singlePreedit ? preview : query);
  const [listOpen, setListOpen] = useState(false);
  const [listLimit, setListLimit] = useState(24);
  const [limits, setLimits] = useState({ facilities: 12, stops: 12 });
  const pendingFocus = useRef<{ section: string; index: number } | null>(null);
  const openStopButton = useRef<HTMLButtonElement>(null);
  const focusOpenStop = useRef(false);
  useEffect(() => {
    if (!pendingFocus.current) return;
    const { section, index } = pendingFocus.current;
    const row = document.getElementById(section)?.closest('section')?.querySelectorAll<HTMLButtonElement>('.place-row')[index];
    row?.focus({ preventScroll: true });
    pendingFocus.current = null;
  }, [limits, listLimit]);
  useEffect(() => { setListLimit(24); }, [categories]);
  useEffect(() => { if (selection) { setExpanded(false); setResultsOpen(false); } else setResultsOpen(true); }, [selection]);
  const term = query.trim();
  const resultTerm = resultQuery.trim();
  const resultsCurrent = query === resultQuery;
  const resultsList = useRef<HTMLDivElement>(null);
  const listScrolled = useRef(false);
  // Keep matching rows mounted across query changes. As with a fresh list,
  // start at the first result even if the previous search was scrolled.
  useLayoutEffect(() => {
    if (listScrolled.current && resultsList.current) resultsList.current.scrollTop = 0;
    listScrolled.current = false;
  }, [resultQuery]);
  const showResults = Boolean(term && resultTerm && resultsOpen);
  const locatedChoice = locatedStop ? choiceText(locatedStop) : null;
  useEffect(() => {
    if (!resultsOpen && locatedStop && focusOpenStop.current) {
      openStopButton.current?.focus({ preventScroll: true });
      focusOpenStop.current = false;
    }
  }, [locatedStop, resultsOpen]);
  const searching = showResults;
  const cache = useMemo<StopTextCache>(() => new WeakMap(), []);
  const index = useMemo(() => createStopIndex(stops, cache), [stops, cache]);
  useEffect(() => index.warm(), [index]);
  const stopEntries = useMemo(() => searching ? index.all() : [], [index, searching]);
  // Share the timetable's ID lookup. Don't fetch it on map load, or block
  // a name search while the municipality labels are still arriving.
  const [areas, setAreas] = useState<Record<string, string> | null | false>(null);
  const cityQuery = searching && mode === 'national' && hasMunicipality(resultQuery);
  const filterAreas = cityQuery && areas ? areas : undefined;
  const waitingForAreas = cityQuery && areas === null;
  const entries = useMemo(() => searchEntries ?? (searching ? facilitySearchIndex(facilities) : []), [searchEntries, facilities, searching]);
  const matches = useMemo(() => searching
    ? { stops: waitingForAreas ? [] : searchStops(resultQuery, stopEntries, filterAreas), facilities: searchFacilities(resultQuery, entries) }
    : { stops: [], facilities: [] }, [searching, resultQuery, stopEntries, entries, filterAreas, waitingForAreas]);
  const { stopRows, duplicateNames } = useMemo(() => stopSearchRows(
    matches.stops.slice(0, limits.stops), areas || undefined), [matches.stops, limits.stops, areas]);
  const loadAreas = areas === null && mode === 'national' && resultsCurrent && !composing && (cityQuery || duplicateNames);
  useEffect(() => {
    if (loadAreas) void import('./data/stop-municipalities.json').then(data => setAreas(data.default)).catch(() => setAreas(false));
  }, [loadAreas]);
  // Only the exact, unique name can warm one detail file. Selection always uses the clicked ID.
  const exactId = showResults && resultsCurrent && !composing && term.length >= 2 && matches.facilities.length === 1
    && matches.facilities[0][1] === term ? matches.facilities[0][0] : '';
  useLayoutEffect(() => {
    if (exactId && !(navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData) onExactMatch?.(exactId);
  }, [exactId, onExactMatch]);
  const changeQuery = (value: string) => { onQueryChange?.(); pendingFocus.current = null; focusOpenStop.current = false; setQuery(value); setResultsOpen(true); setLimits({ facilities: 12, stops: 12 }); };
  const clearQuery = () => { changeQuery(''); document.getElementById('place-search')?.focus(); };
  const byCategory = useMemo(() => {
    const counts = new Map<ShoppingCategory, number>();
    for (const feature of facilities) {
      const id = categoryOf(feature).id;
      counts.set(id, (counts.get(id) ?? 0) + 1);
    }
    return counts;
  }, [facilities]);
  const visibleCount = categories.reduce((total, id) => total + (byCategory.get(id) ?? 0), 0);
  const visible = useMemo(() => listOpen ? facilities.filter(f => categories.includes(categoryOf(f).id)) : [], [listOpen, facilities, categories]);
  const chooseStop = (id: string) => { focusOpenStop.current = true; setExpanded(false); setResultsOpen(false); onStop(id); };
  const chooseFacility = (id: string) => { setExpanded(false); setResultsOpen(false); setListOpen(false); onFacility(id); };
  const facilityRow = ([id, name, city, categoryId,,,note,exclusion,audit,status,location]: FacilitySearchEntry) => {
    const category = facilityCategory(categoryId);
    return <button key={id} className="place-row" onClick={() => chooseFacility(id)}>
      <span className="category-symbol" style={{ background: category.color }}><FacilityIcon category={category.id} /></span>
      <span><strong>{name}</strong>{note && <small>{note}</small>}{exclusion && <small className="facility-map-location-warning">{exclusion}</small>}<small>{city ? `${city} · ` : ''}{category.name}</small>{audit && <small className={`audit-badge audit-${status}`}>{audit}</small>}{location && <small className="facility-map-location-warning">{location}</small>}</span><span className="row-arrow" aria-hidden="true">›</span>
    </button>;
  };
  return <aside className={`map-panel${expanded ? ' is-expanded' : ''}${showResults ? ' is-searching' : ''}`} aria-label="地図の検索と表示設定">
    <div className="search-field"><MapIcon name="search" /><label className="sr-only" htmlFor="place-search">バス停・暮らしの施設を検索</label><input id="place-search" type="search" placeholder="バス停・暮らしの施設を検索" value={query} onCompositionStart={() => { setPreview(query); setComposing(true); }} onCompositionEnd={() => setComposing(false)} onChange={e => changeQuery(e.target.value)} onKeyDown={e => { if (e.key === 'Escape' && query) { e.stopPropagation(); clearQuery(); } }} autoComplete="off" />{query && <button className="search-clear" aria-label="検索をクリア" onClick={clearQuery}><MapIcon name="close" /></button>}<button className="panel-toggle icon-button" aria-label={expanded ? '表示設定を閉じる' : '表示設定を開く'} aria-expanded={expanded} aria-controls="map-options" onClick={() => { setOptionsVisited(true); setExpanded(p => !p); if (!expanded) setResultsOpen(false); }}><MapIcon name={expanded ? 'close' : 'layers'} /></button></div>
    {municipalFailed && <button className="text-button error-text" onClick={retryMunicipal}>岩国市・光市のデータを再読み込み</button>}
    {shoppingError && <button className="text-button error-text" onClick={retryShopping}>施設を再読み込み</button>}
    {term && !resultsOpen && locatedChoice && <button ref={openStopButton} type="button" className="located-stop-action" onClick={() => onOpenStop(locatedChoice.id)}>
      <span>{locatedChoice.name}の詳細を開く</span>
      <small>{locatedChoice.originLabel}</small>
    </button>}
    {term && !resultsOpen && <button className="search-return" onClick={() => { onReturnSearch(); setResultsOpen(true); document.getElementById('place-search')?.focus(); }}>← 「{term}」の検索結果に戻る</button>}
    {showResults ? <div className="search-results" ref={resultsList}
      onScroll={event => { listScrolled.current = event.currentTarget.scrollTop !== 0; }} inert={!resultsCurrent} aria-label="検索結果"><p className="list-label" role="status">検索結果 {matches.stops.length + matches.facilities.length}件{busy || waitingForAreas || (!searchEntries && shoppingLoading) ? '（読み込み中）' : ''}</p>
      {matches.facilities.length > 0 && <section aria-labelledby="facility-results-title"><h3 className="result-group-title" id="facility-results-title">施設（参考記録を含む） <span>{matches.facilities.length}件</span></h3>
        {matches.facilities.slice(0, limits.facilities).map(facilityRow)}
        {matches.facilities.length > limits.facilities && <button className="more-results" onClick={() => { pendingFocus.current = { section: 'facility-results-title', index: limits.facilities }; setLimits(p => ({ ...p, facilities: p.facilities + 12 })); }}>施設をさらに表示（残り{matches.facilities.length - limits.facilities}件）</button>}
      </section>}
      {matches.stops.length > 0 && <section aria-labelledby="stop-results-title"><h3 className="result-group-title" id="stop-results-title">バス停 <span>{matches.stops.length}件</span></h3>
        {stopRows.map(({ stop, title, label, route }) => <button className="place-row" key={stopId(stop)} onClick={() => chooseStop(stopId(stop))}><span className={`stop-symbol${stop.properties.source_kind === 'municipal' ? ' municipal-symbol' : ''}`}><MapIcon name="bus" /></span><span><strong>{title}</strong><small>{label}</small>{route && <small>{route}</small>}</span><span className="row-arrow" aria-hidden="true">›</span></button>)}
        {matches.stops.length > limits.stops && <button className="more-results" onClick={() => { pendingFocus.current = { section: 'stop-results-title', index: limits.stops }; setLimits(p => ({ ...p, stops: p.stops + 12 })); }}>バス停をさらに表示（残り{matches.stops.length - limits.stops}件）</button>}
      </section>}
      {!busy && !waitingForAreas && (searchEntries || (!shoppingLoading && !shoppingError)) && !matches.stops.length && !matches.facilities.length && <p className="helper-text">該当する登録データがありません。短い名前でもお試しください。</p>}
    </div> : <>
      <div className="panel-options" id="map-options">
        <section className="category-section"><div className="section-label"><h3 id="facility-list-title">暮らしの施設</h3><span>表示する種類</span></div>
          <p className="helper-text facility-map-note">バス停を選ぶと、周辺の施設が地図に表示されます。</p>
          {optionsVisited && <div className="category-groups">{FACILITY_GROUPS.map(group => <details key={group.id}><summary>{group.name}<span>{SHOPPING_CATEGORIES.filter(c => c.group === group.id && categories.includes(c.id)).length}/{SHOPPING_CATEGORIES.filter(c => c.group === group.id).length}種類</span></summary><div className="category-filters">{SHOPPING_CATEGORIES.filter(c => c.group === group.id).map(category => <button key={category.id} aria-pressed={categories.includes(category.id)} onClick={() => onCategories(categories.includes(category.id) ? categories.filter(c => c !== category.id) : [...categories, category.id])}>
            <span className="category-symbol" style={{ background: category.color }}><FacilityIcon category={category.id} /></span><span>{category.name}<small className="category-count">{byCategory.get(category.id) ?? 0}件</small></span><span className="filter-check" aria-hidden="true">{categories.includes(category.id) ? '✓' : '+'}</span>
          </button>)}</div></details>)}</div>}
          {shoppingError ? null : shoppingLoading ? <p className="helper-text" role="status">施設を読み込み中…</p> : <button className="list-toggle" aria-expanded={listOpen} onClick={() => setListOpen(p => !p)}>施設一覧 <span>{visibleCount}件 <span aria-hidden="true">{listOpen ? '−' : '+'}</span></span></button>}
          {listOpen && <div className="facility-list">{visible.slice(0, listLimit).map(facilitySearchEntry).map(facilityRow)}{visible.length > listLimit && <button className="more-results" onClick={() => { pendingFocus.current = { section: 'facility-list-title', index: listLimit }; setListLimit(n => n + 24); }}>一覧をさらに表示（残り{visible.length - listLimit}件）</button>}{!visible.length && <p className="helper-text">表示する種類を選んでください。</p>}</div>}
        </section>
        <div className="panel-source">{busy ? <p role="status">{stops.length ? "国の資料にあるバス停を表示中。市町の資料と乗り場を読み込み中…" : "バス停を読み込み中…"}</p> : presentation || mode === 'national' ? <p><span className="bus-dot" aria-hidden="true" /> 国の資料 {stops.filter(s => s.properties.source_kind === 'national').length.toLocaleString('ja-JP')}件<br /><span className="bus-dot municipal-dot" aria-hidden="true" /> {municipalFailed ? '市町の資料は読み込み待ち' : `市町の資料 ${stops.filter(s => s.properties.source_kind === 'municipal').length}件`}{stops.some(s => s.properties.source_kind === 'boarding-study') && <><br />個別の乗り場 {stops.filter(s => s.properties.source_kind === 'boarding-study').length}件</>}</p> : <p>徒歩圏の試作 · OSMの7地点</p>}</div>
        {!presentation && <>
          <button className="panel-about" onClick={() => { setExpanded(false); changeQuery(''); onMode(); }}>{mode === 'national' ? 'おのだ周辺の徒歩圏試作' : '県全体のバス停に戻る'}<MapIcon name="arrow" /></button>
          <a className="panel-about" href={`${import.meta.env.BASE_URL}route-living.html`}>光市のバスで午前の買い物を試す <span aria-hidden="true">↗</span></a>
        </>}
        <a className="panel-about" href={`${import.meta.env.BASE_URL}about.html`}>使い方・データの出典 <span aria-hidden="true">↗</span></a>
      </div>
    </>}
  </aside>;
}
