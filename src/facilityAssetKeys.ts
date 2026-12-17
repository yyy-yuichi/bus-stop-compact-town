export const detailShardCount = 512;

export function facilityDetailKey(id: string): `facility-detail-${number}` {
  let hash = 2166136261;
  for (let i = 0; i < id.length; i++) hash = Math.imul(hash ^ id.charCodeAt(i), 16777619);
  return `facility-detail-${(hash >>> 0) % detailShardCount}`;
}

// Keep one digest per shard in the initial script, not two copies of every key.
export function detailFileName(key: string, digests: string) {
  const offset = Number(key.slice('facility-detail-'.length)) * 16;
  const hash = digests.slice(offset, offset + 16);
  return hash.length === 16 ? `data/initial-${key}-${hash}.json.gz` : undefined;
}
