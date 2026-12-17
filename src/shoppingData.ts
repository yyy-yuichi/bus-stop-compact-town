import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { ShoppingFeature } from './types';
import { readStartupData, readStartupFacilities } from './startupData';
import { prepareFacilitiesDuringLoad } from './bakedWalking';
import type { FacilitySearchEntry } from './placeSearch';
import { facilityDetailKey } from './facilityAssetKeys';

export { SHOPPING_CATEGORIES, categoryOf } from './facilityCatalog';
export type { ShoppingCategory } from './facilityCatalog';

async function loadFacilities(signal: AbortSignal) {
  const prepared = await readStartupFacilities<ShoppingFeature>(signal);
  if (prepared?.length) {
    await prepareFacilitiesDuringLoad(prepared, signal);
    return prepared;
  }
  const { facilitySources, resolveMapFacilities } = await import('./resolveMapFacilities');
  const inputs = await Promise.all(facilitySources.map(async file => {
    const response = await fetch(`${import.meta.env.BASE_URL}data/${file}`, { signal });
    if (!response.ok) throw Error('Facility data unavailable');
    return response.json();
  }));
  return resolveMapFacilities(inputs);
}

export function useFacilitySearchData(enabled: boolean) {
  const [entries, setEntries] = useState<FacilitySearchEntry[] | null>(null);
  const [loading, setLoading] = useState(enabled);
  useEffect(() => {
    if (!enabled) return;
    const abort = new AbortController();
    readStartupData<FacilitySearchEntry[]>('facility-search', abort.signal, 'high').then(result => {
      if (!abort.signal.aborted) { setEntries(result); setLoading(false); }
    }).catch(() => {});
    return () => abort.abort();
  }, [enabled]);
  return { entries, loading };
}

// Keep at most one file from a unique exact match. It is only a hint: the
// selected ID must still be present in that file or we fetch on demand.
function requestDetail(id: string) {
  const controller = new AbortController();
  const key = facilityDetailKey(id);
  const data = readStartupData<ShoppingFeature[]>(key, controller.signal, 'high').catch(() => null);
  return { key, controller, data };
}

export function useFacilityDetail(id: string, enabled: boolean) {
  const [current, setCurrent] = useState<ShoppingFeature>();
  const hint = useRef<ReturnType<typeof requestDetail> | null>(null);
  const prepare = useCallback((value: string) => {
    if (!value || !enabled || id || String(current?.id) === value || hint.current?.key === facilityDetailKey(value)) return;
    hint.current?.controller.abort();
    const next = requestDetail(value);
    hint.current = next;
    void next.data.then(rows => {
      if (!rows && hint.current === next) hint.current = null;
    });
  }, [enabled, id, current]);

  useEffect(() => () => {
    hint.current?.controller.abort();
    hint.current = null;
  }, []);
  useLayoutEffect(() => {
    if (!id || !enabled || String(current?.id) === id) return;
    const saved = hint.current;
    hint.current = null;
    const matches = saved && !saved.controller.signal.aborted && saved.key === facilityDetailKey(id);
    if (!matches) saved?.controller.abort();
    let active = matches ? saved : requestDetail(id);
    const read = async () => {
      let feature = (await active.data)?.find(row => String(row.id) === id);
      // A click can race a failed hint. Retry the user's request once in that case.
      if (!feature && matches && !active.controller.signal.aborted) {
        active = requestDetail(id);
        feature = (await active.data)?.find(row => String(row.id) === id);
      }
      if (!active.controller.signal.aborted) setCurrent(feature);
    };
    void read();
    return () => active.controller.abort();
  }, [id, enabled, current]);
  return { prepare, feature: current && String(current.id) === id ? current : undefined };
}

export function useShoppingData(enabled = true) {
  const [features, setFeatures] = useState<ShoppingFeature[]>([]);
  const [error, setError] = useState(false);
  const [loading, setLoading] = useState(true);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!enabled) return;
    const abort = new AbortController();
    setLoading(true);
    setError(false);
    loadFacilities(abort.signal).then(data => {
      if (!abort.signal.aborted) { setFeatures(data); setLoading(false); }
    }).catch(() => {
      if (!abort.signal.aborted) { setError(true); setLoading(false); }
    });
    return () => abort.abort();
  }, [attempt, enabled]);
  return { features, error, loading, retry: () => setAttempt(n => n + 1) };
}
