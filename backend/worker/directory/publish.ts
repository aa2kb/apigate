import { sha256Hex } from "../lib/hash";
import { auditDirectory } from "./audit-directory";
import { projections } from "./projections";
import { sealSnapshot } from "./seal-snapshot";
import type { DirectoryEnv, Snapshot } from "./snapshot";

const RETRY_MS = 10_000;

/** How much one publication wrote, removed and compared. */
export type Published = Omit<Awaited<ReturnType<typeof projections>>, "records"> & {
  written: number;
  removed: number;
  compared: number;
};

async function writeChanged(
  env: DirectoryEnv,
  storage: DurableObjectStorage,
  records: ReadonlyMap<string, Snapshot>,
): Promise<{ written: number; removed: number }> {
  const previous = await storage.list<string>({ prefix: "v1:" });
  let written = 0;
  for (const [key, snapshot] of records) {
    const digest = await sha256Hex(JSON.stringify(snapshot));
    if (previous.get(key) !== digest) {
      // Persist intent before I/O so a failed or interrupted write gets retried.
      await storage.put(key, "pending");
      await env.GATEWAY_KV.put(key, await sealSnapshot(env, key, snapshot));
      await storage.put(key, digest);
      written += 1;
    }
    previous.delete(key);
  }
  for (const key of previous.keys()) {
    await env.GATEWAY_KV.delete(key);
    await storage.delete(key);
  }
  return { written, removed: previous.size };
}

/**
 * Writes the changed snapshots to KV. Only the named publication object does this. It remembers
 * successful digests separately from KV, so a cached read can never undo a rapid edit or revocation.
 */
export async function publish(
  env: DirectoryEnv,
  storage: DurableObjectStorage,
  { audit }: { audit: boolean },
): Promise<Published> {
  await storage.setAlarm(Date.now() + RETRY_MS);
  const { records, ...counts } = await projections(env);
  const changes = await writeChanged(env, storage, records);
  if (audit) await auditDirectory(env, records);
  await storage.deleteAlarm();
  return { ...counts, ...changes, compared: audit ? records.size : 0 };
}
