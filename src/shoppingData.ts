import { useEffect, useState } from 'react';
import type { ShoppingFeature } from './types';
import { readStartupData } from './startupData';

export { SHOPPING_CATEGORIES, categoryOf } from './facilityCatalog';
export type { ShoppingCategory } from './facilityCatalog';

async function loadFacilities(signal: AbortSignal) {
  const prepared = await readStartupData<ShoppingFeature[]>('facilities', signal);
  if (Array.isArray(prepared) && prepared.length) return prepared;
  const { facilitySources, resolveMapFacilities } = await import('./resolveMapFacilities');
  const inputs = await Promise.all(facilitySources.map(async file => {
    const response = await fetch(`${import.meta.env.BASE_URL}data/${file}`, { signal });
    if (!response.ok) throw Error('Facility data unavailable');
    return response.json();
  }));
  return resolveMapFacilities(inputs);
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
