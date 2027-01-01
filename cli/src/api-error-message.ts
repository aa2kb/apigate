import { channel } from "node:diagnostics_channel";

const previewLength = 200;

function describeError(detail: unknown, fallback: string): string {
  if (typeof detail !== "object" || detail === null || !("message" in detail)) return fallback;
  if (typeof detail.message !== "string" || !detail.message) return fallback;
  if ("code" in detail && typeof detail.code === "string" && detail.code) {
    return `${detail.message} (${detail.code})`;
  }
  return detail.message;
}

function cooldown(detail: unknown, response: Response): string {
  if (response.status !== 429 || typeof detail !== "object" || detail === null) return "";
  if (!("code" in detail) || detail.code !== "slug_cooldown") return "";
  if (!("nextAllowedAt" in detail) || typeof detail.nextAllowedAt !== "number") return "";
  const time = new Date(detail.nextAllowedAt).toISOString();
  return ` Next change ${time} (${response.headers.get("retry-after")} seconds).`;
}

/** Keep the CLI's HTTP fallback for non-JSON responses. Diagnostics never include the body. */
export async function apiErrorMessage(response: Response): Promise<string> {
  const text = await response.text();
  let message = `HTTP ${response.status}`;
  try {
    const body: unknown = JSON.parse(text);
    if (body === null) return `${message}: ${text.slice(0, previewLength)}`;
    if (typeof body === "object" && "error" in body) {
      message = describeError(body.error, message);
      message += cooldown(body.error, response);
    }
  } catch (error) {
    channel("apigate.cli.fallback").publish({
      operation: "apiError",
      code: error instanceof SyntaxError ? "INVALID_JSON" : "INVALID_RESPONSE",
    });
    if (text) return `${message}: ${text.slice(0, previewLength)}`;
  }
  return message;
}
