import { DurableObject } from "cloudflare:workers";

import { createDb } from "../../db/client";
import { projections } from "../directory/projections";
import { publish } from "../directory/publish";
import type { Published } from "../directory/publish";
import { refreshDirectory } from "../directory/refresh-directory";
import { sealSnapshot } from "../directory/seal-snapshot";
import { getCipher } from "../lib/cipher";
import { MINUTE, now } from "../lib/time";
import { readOnly } from "../read-only";
import type { Bindings } from "../types";
import { ensureFreshToken } from "./token-manager";
import { MIN_VALIDITY } from "./token-request";
import type { RefreshTrigger, TokenRequest, TokenResult } from "./token-request";

const DIRECTORY_KEY = /^v1:[a-f0-9]{64}$/;

/**
 * One instance per connection (idFromName(connectionId); endpoints that were migrated keep their id) and one per rate-limited endpoint (`rl:{endpointId}`). The only place tokens are refreshed:
 * calls are serialized, so a single-use refresh token is never spent twice. Caches the current
 * access token in memory for the router.
 */
export class IntegrationToken extends DurableObject<Bindings> {
  private cache: { accessToken: string; expiresAt: number } | null = null;
  private queue: Promise<unknown> = Promise.resolve();
  private window = { start: 0, count: 0 };

  /** Runs `work` after every earlier call has finished (no interleaving across awaits). */
  private async serialize<T>(work: () => Promise<T> | T): Promise<T> {
    const call = this.startAfter(this.queue, work);
    // The caller gets the failure of its own call. The queue only needs to know that the call has ended.
    this.queue = Promise.allSettled([call]);
    return call;
  }

  /** `earlier` never fails: it only tells that the calls before this one have ended. */
  private async startAfter<T>(earlier: Promise<unknown>, work: () => Promise<T> | T): Promise<T> {
    await earlier;
    return work();
  }

  private async load(request: TokenRequest): Promise<TokenResult> {
    const { cache, env } = this;
    if (!request.force && cache && cache.expiresAt - now() > request.minValidityMs) {
      return { ok: true, ...cache, refreshed: false };
    }
    const deps = {
      db: createDb(env),
      cipher: await getCipher(env),
      publicUrl: env.PUBLIC_URL,
      readOnly: readOnly(env),
    };
    const result = await ensureFreshToken(deps, request);
    if (!deps.readOnly && env.GATEWAY_KV && (!result.ok || result.refreshed)) {
      this.ctx.waitUntil(refreshDirectory(env));
    }
    this.cache = result.ok
      ? { accessToken: result.accessToken, expiresAt: result.expiresAt }
      : null;
    return result;
  }

  /** A token valid for at least `minValidityMs` (default 5 minutes). `trigger` is logged if this refreshes. */
  async getAccessToken(
    connectionId: string,
    trigger: RefreshTrigger,
    minValidityMs = MIN_VALIDITY,
  ): Promise<TokenResult> {
    const request = { connectionId, trigger, minValidityMs, force: false };
    return this.serialize(async () => this.load(request));
  }

  /** Refresh now (admin button, or the router after an upstream 401). */
  async forceRefresh(connectionId: string, trigger: RefreshTrigger): Promise<TokenResult> {
    const request = { connectionId, trigger, minValidityMs: MIN_VALIDITY, force: true };
    return this.serialize(async () => this.load(request));
  }

  /**
   * Publishes what changed. Only the directory instance receives this RPC. Alarms retry partial
   * publications, including rapid changes that hit the per-key write limit.
   */
  async publishDirectory(audit: boolean): Promise<Published> {
    return this.serialize(async () => {
      const kv = this.env.GATEWAY_KV;
      if (!kv) throw new Error("Missing gateway directory");
      return publish({ ...this.env, GATEWAY_KV: kv }, this.ctx.storage, { audit });
    });
  }

  override async alarm(): Promise<void> {
    await this.publishDirectory(false);
  }

  /** The sealed snapshot of a published gateway, for a proxy that did not find it in KV yet. */
  async resolveGateway(key: string): Promise<string | null> {
    if (!DIRECTORY_KEY.test(key) || !this.env.GATEWAY_KV) return null;
    const published = await this.ctx.storage.get<string>(key);
    if (!published) return null;
    const { records } = await projections(this.env);
    const row = records.get(key);
    return row ? sealSnapshot(this.env, key, row) : null;
  }

  /**
   * Per-endpoint rate limit: a fixed one-minute window counted in memory. Named `rl:{endpointId}` (not a connection), so
   * endpoints that share a connection are limited separately. A restart of the object resets the count (at worst one extra window).
   */
  takeRateSlot(limit: number): { allowed: boolean; retryAfterSeconds: number } {
    const at = now();
    if (at - this.window.start >= MINUTE) this.window = { start: at, count: 0 };
    const { window } = this;
    if (window.count >= limit) {
      return {
        allowed: false,
        retryAfterSeconds: Math.max(1, Math.ceil((window.start + MINUTE - at) / 1000)),
      };
    }
    window.count++;
    return { allowed: true, retryAfterSeconds: 0 };
  }

  /** Forget the cached token (after connect or disconnect). */
  async reset(): Promise<void> {
    return this.serialize(() => {
      this.cache = null;
    });
  }
}
