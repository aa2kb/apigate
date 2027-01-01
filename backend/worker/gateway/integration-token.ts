import { DurableObject } from "cloudflare:workers";

import { createDb } from "../../db/client";
import { projections, publish, refreshDirectory, seal } from "../directory/publisher";
import { getCipher } from "../lib/cipher";
import { now } from "../lib/time";
import { readOnly } from "../read-only";
import type { Bindings } from "../types";
import { ensureFreshToken, MIN_VALIDITY } from "./token-manager";
import type { RefreshTrigger, TokenResult } from "./token-manager";

/**
 * One instance per connection (idFromName(connectionId); endpoints that were migrated keep their id) and one per rate-limited endpoint (`rl:{endpointId}`). The only place tokens are refreshed:
 * calls are serialized, so a single-use refresh token is never spent twice. Caches the current
 * access token in memory for the router.
 */
export class IntegrationToken extends DurableObject<Bindings> {
  private cache: { accessToken: string; expiresAt: number } | null = null;
  private queue: Promise<unknown> = Promise.resolve();

  /** Runs `fn` after every earlier call has finished (no interleaving across awaits). */
  private serialize<T>(fn: () => Promise<T>): Promise<T> {
    const run = this.queue.then(fn, fn);
    // The caller gets the failure of its own call. The queue only needs to know that the call has ended.
    this.queue = Promise.allSettled([run]);
    return run;
  }

  private async load(
    connectionId: string,
    trigger: RefreshTrigger,
    minValidityMs: number,
    force: boolean,
  ): Promise<TokenResult> {
    if (!force && this.cache && this.cache.expiresAt - now() > minValidityMs) {
      return { ok: true, ...this.cache, refreshed: false };
    }
    const deps = {
      db: createDb(this.env),
      cipher: await getCipher(this.env),
      publicUrl: this.env.PUBLIC_URL,
    };
    const result = await ensureFreshToken(
      { ...deps, readOnly: readOnly(this.env) },
      connectionId,
      trigger,
      minValidityMs,
      force,
    );
    if (!readOnly(this.env) && this.env.GATEWAY_KV && (!result.ok || result.refreshed)) {
      this.ctx.waitUntil(Promise.resolve(refreshDirectory(this.env)));
    }
    this.cache = result.ok
      ? { accessToken: result.accessToken, expiresAt: result.expiresAt }
      : null;
    return result;
  }

  /** A token valid for at least `minValidityMs` (default 5 minutes). `trigger` is logged if this refreshes. */
  getAccessToken(
    connectionId: string,
    trigger: RefreshTrigger,
    minValidityMs = MIN_VALIDITY,
  ): Promise<TokenResult> {
    return this.serialize(() => this.load(connectionId, trigger, minValidityMs, false));
  }

  /** Refresh now (admin button, or the router after an upstream 401). */
  forceRefresh(connectionId: string, trigger: RefreshTrigger): Promise<TokenResult> {
    return this.serialize(() => this.load(connectionId, trigger, MIN_VALIDITY, true));
  }

  // Only the directory instance receives these RPCs. Alarms retry partial
  // publications, including rapid changes that hit the per-key write limit.
  publishDirectory(audit: boolean) {
    return this.serialize(async () => {
      const kv = this.env.GATEWAY_KV;
      if (!kv) throw new Error("Missing gateway directory");
      return publish({ ...this.env, GATEWAY_KV: kv }, this.ctx.storage, audit);
    });
  }

  override async alarm() {
    await this.publishDirectory(false);
  }

  async resolveGateway(key: string) {
    if (!/^v1:[a-f0-9]{64}$/.test(key) || !this.env.GATEWAY_KV) return null;
    if (!(await this.ctx.storage.get(key))) return null;
    const row = (await projections(this.env)).records.get(key);
    return row ? seal(this.env, key, row) : null;
  }

  private window = { start: 0, count: 0 };

  /**
   * Per-endpoint rate limit: a fixed one-minute window counted in memory. Named `rl:{endpointId}` (not a connection), so
   * endpoints that share a connection are limited separately. A restart of the object resets the count (at worst one extra window).
   */
  takeRateSlot(limit: number): { allowed: boolean; retryAfterSeconds: number } {
    const t = now();
    if (t - this.window.start >= 60_000) this.window = { start: t, count: 0 };
    const window = this.window;
    if (window.count >= limit) {
      return {
        allowed: false,
        retryAfterSeconds: Math.max(1, Math.ceil((window.start + 60_000 - t) / 1000)),
      };
    }
    window.count++;
    return { allowed: true, retryAfterSeconds: 0 };
  }

  /** Forget the cached token (after connect or disconnect). */
  reset(): Promise<void> {
    return this.serialize(async () => {
      this.cache = null;
    });
  }
}

export { tokenStub } from "./token-stub";
