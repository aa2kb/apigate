import type { Db } from "../../db/client";
import type { Cipher } from "../lib/crypto";
import { MINUTE } from "../lib/time";

/** Default: a token handed to the router must stay valid at least this long. */
export const MIN_VALIDITY = 5 * MINUTE;

/** A usable access token, or why there is none. */
export type TokenResult =
  | { ok: true; accessToken: string; expiresAt: number; refreshed: boolean }
  | {
      ok: false;
      code: "not_found" | "not_connected" | "needs_reconnect" | "refresh_failed";
      message: string;
    };

/** What looking up and refreshing a token needs. */
export type TokenDeps = {
  db: Db;
  cipher: Cipher;
  publicUrl: string;
  readOnly?: boolean;
  fetcher?: typeof fetch;
};

/** Who asked for the token: recorded in the activity log when it causes a refresh. */
export type RefreshTrigger =
  | { source: "user"; userId: string }
  | { source: "cron" }
  | { source: "gateway"; gatewayKeyId: string; reason: "expiring" | "upstream_401" };

/** One question for a connection's token. */
export type TokenRequest = {
  connectionId: string;
  trigger: RefreshTrigger;
  /** How long the token must stay valid at least. */
  minValidityMs: number;
  /** Refreshes the token even when it is still valid. */
  force: boolean;
};
