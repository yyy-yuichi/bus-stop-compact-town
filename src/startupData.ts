type StartupData = 'national' | 'municipal' | 'boarding' | 'facilities';
declare const __STARTUP_DATA__: Record<StartupData, string> | null;

const files = typeof __STARTUP_DATA__ === 'undefined' ? null : __STARTUP_DATA__;

export async function readStartupData<T>(name: StartupData, signal: AbortSignal): Promise<T | null> {
  if (!files || typeof DecompressionStream !== 'function') return null;
  try {
    const response = await fetch(`${import.meta.env.BASE_URL}${files[name]}`, { signal });
    if (!response.ok || !response.body) return null;
    return await new Response(response.body.pipeThrough(new DecompressionStream('gzip'))).json() as T;
  } catch (error) {
    if (signal.aborted) throw error;
    return null;
  }
}
