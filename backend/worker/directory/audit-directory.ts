import type { DirectoryEnv, Snapshot } from "./snapshot";
import { unpackSnapshot } from "./unpack-snapshot";

const KV_CACHE_SECONDS = 30;

async function isPublished(
  env: DirectoryEnv,
  name: string,
  snapshot: Snapshot | undefined,
): Promise<boolean> {
  const raw = await env.GATEWAY_KV.get(name, { cacheTtl: KV_CACHE_SECONDS });
  if (!raw) return false;
  return JSON.stringify(await unpackSnapshot(env, name, raw)) === JSON.stringify(snapshot);
}

/** Reads the whole published directory back and throws when it differs from the database. */
export async function auditDirectory(
  env: DirectoryEnv,
  records: ReadonlyMap<string, Snapshot>,
): Promise<void> {
  const pending = new Set(records.keys());
  let cursor: string | undefined;
  do {
    const page = await env.GATEWAY_KV.list({ prefix: "v1:", ...(cursor && { cursor }) });
    for (const { name } of page.keys) {
      if (!pending.delete(name) || !(await isPublished(env, name, records.get(name)))) {
        throw new Error("Gateway comparison failed");
      }
    }
    cursor = page.list_complete ? undefined : page.cursor;
  } while (cursor);
  if (pending.size > 0) throw new Error("Missing gateway records");
}
