import { useEffect, useState } from 'react';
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

export function useFacilityDetail(id: string, enabled: boolean) {
  const [request, setRequest] = useState<{ id: string; result: ShoppingFeature[] | null } | null>(null);
  useEffect(() => {
    if (!id || !enabled) return;
    const abort = new AbortController();
    readStartupData<ShoppingFeature[]>(facilityDetailKey(id), abort.signal, 'high').then(result => {
      if (!abort.signal.aborted) setRequest({ id, result });
    }).catch(() => {});
    return () => abort.abort();
  }, [id, enabled]);
  return request?.id === id ? request.result?.find(feature => String(feature.id) === id) : undefined;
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
