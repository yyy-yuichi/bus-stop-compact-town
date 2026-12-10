export const detailShardCount = 64;

export function facilityDetailKey(id: string): `facility-detail-${number}` {
  let hash = 2166136261;
  for (let i = 0; i < id.length; i++) hash = Math.imul(hash ^ id.charCodeAt(i), 16777619);
  return `facility-detail-${(hash >>> 0) % detailShardCount}`;
}
