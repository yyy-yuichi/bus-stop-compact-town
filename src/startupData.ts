import { detailFileName } from './facilityAssetKeys';
type StartupData = 'national' | 'municipal' | 'boarding' | 'facilities' | 'facility-search' | `facility-detail-${number}`;
declare const __STARTUP_DATA__: Partial<Record<StartupData | 'detailHashes', string>> | null;

const files = typeof __STARTUP_DATA__ === 'undefined' ? null : __STARTUP_DATA__;

async function fetchStartupData(name: StartupData, signal: AbortSignal, priority: RequestPriority) {
  const path = files?.detailHashes && name.startsWith('facility-detail-')
    ? detailFileName(name, files.detailHashes) : files?.[name];
  if (!path || typeof DecompressionStream !== 'function') return null;
  const response = await fetch(`${import.meta.env.BASE_URL}${path}`, { signal, priority });
  return response.ok && response.body ? response.body.pipeThrough(new DecompressionStream('gzip')) : null;
}

export async function readStartupData<T>(name: StartupData, signal: AbortSignal, priority: RequestPriority = 'auto'): Promise<T | null> {
  try {
    const stream = await fetchStartupData(name, signal, priority);
    return stream ? await new Response(stream).json() as T : null;
  } catch (error) {
    if (signal.aborted) throw error;
    return null;
  }
}
import { yieldToBrowser } from './yieldToBrowser';


export async function readStartupFacilities<T>(signal: AbortSignal): Promise<T[] | null> {
  if (typeof TextDecoderStream !== 'function') return readStartupData<T[]>('facilities', signal, 'low');
  try {
    const stream = await fetchStartupData('facilities', signal, 'low');
    if (!stream) return null;
    const reader = stream.pipeThrough(new TextDecoderStream()).getReader();
    const records: T[] = [];
    let pending = '', opened = false, closed = false, comma = false;
    let deadline = performance.now() + 6;
    try {
      while (true) {
        signal.throwIfAborted();
        const { value, done } = await reader.read();
        if (done) break;
        pending += value;
        let start = 0;
        for (let end = pending.indexOf('\n'); end !== -1; end = pending.indexOf('\n', start)) {
          const line = pending.slice(start, end).trim();
          start = end + 1;
          if (!line) continue;
          if (!opened && line === '[') { opened = true; continue; }
          if (opened && !closed && !comma && line === ']') { closed = true; continue; }
          if (!opened || closed || (records.length > 0 && !comma)) throw Error('Invalid startup facility array');
          comma = line.endsWith(',');
          records.push(JSON.parse(comma ? line.slice(0, -1) : line) as T);
          if (performance.now() >= deadline) {
            await yieldToBrowser();
            signal.throwIfAborted();
            deadline = performance.now() + 6;
          }
        }
        pending = pending.slice(start);
      }
      return opened && closed && !pending.trim() ? records : null;
    } finally {
      await reader.cancel().catch(() => {});
    }
  } catch (error) {
    if (signal.aborted) throw error;
    return null;
  }
}
