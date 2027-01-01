/** Why the gateway answers a call itself instead of passing it on. */
export type Refusal = {
  status: 400 | 401 | 404 | 405 | 409 | 429 | 502 | 504;
  code: string;
  message: string;
  headers?: Record<string, string>;
};

/** One step of a call: its result, or the reason the call ends here. */
export type Step<Value> = { ok: true; value: Value } | { ok: false; refusal: Refusal };
