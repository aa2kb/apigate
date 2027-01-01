import { HttpError } from "../lib/http-error";
import { joinUrl } from "../providers/join-url";
import type { Step } from "./refusal";

/** The exact URL to call, or a refusal when the path would leave the endpoint's upstream URL. */
export function resolveUpstreamUrl(base: string, path: string, search: string): Step<string> {
  try {
    return { ok: true, value: joinUrl(base, path, search) };
  } catch (error) {
    if (!(error instanceof HttpError)) throw error;
    return {
      ok: false,
      refusal: { status: 400, code: "invalid_request", message: error.message },
    };
  }
}
