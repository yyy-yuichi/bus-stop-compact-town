type StartupData = 'national' | 'municipal' | 'boarding' | 'facilities' | 'facility-search' | `facility-detail-${number}`;
declare const __STARTUP_DATA__: Partial<Record<StartupData, string>> | null;

const files = typeof __STARTUP_DATA__ === 'undefined' ? null : __STARTUP_DATA__;

export async function readStartupData<T>(name: StartupData, signal: AbortSignal, priority: RequestPriority = 'auto'): Promise<T | null> {
  const path = files?.[name];
  if (!path || typeof DecompressionStream !== 'function') return null;
  try {
    const response = await fetch(`${import.meta.env.BASE_URL}${path}`, { signal, priority });
    if (!response.ok || !response.body) return null;
    return await new Response(response.body.pipeThrough(new DecompressionStream('gzip'))).json() as T;
  } catch (error) {
    if (signal.aborted) throw error;
    return null;
  }
}
