import { onTestFinished, vi } from "vitest";

import { ACME, createFakeOAuthApi } from "./fake-oauth-api";

type SentCall = {
  /** The body as it was handed to fetch: a stream, a buffer or nothing. */
  readonly body: unknown;
  readonly headers: Readonly<Record<string, string>>;
  /** What the provider receives. Its body is still unread when `answer` leaves it alone. */
  readonly request: Request;
};

/** The fake Acme provider of one test. */
export type TestProvider = {
  readonly state: ReturnType<typeof createFakeOAuthApi>["state"];
  /** Calls to the API in order, without the calls to the token endpoint. */
  readonly sent: SentCall[];
  /** Set it to answer API calls in another way. The token endpoint keeps working. */
  answer?: (request: Request) => Response | Promise<Response>;
};

/**
 * Gives every test its own fake provider behind `fetch`, for tests that go through the gateway:
 * `const it = bare.extend("upstream", { auto: true }, fakeProvider);`
 */
export function fakeProvider(): TestProvider {
  const { state, handle } = createFakeOAuthApi();
  const upstream: TestProvider = { state, sent: [] };
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const request = new Request(input, init);
    if (!request.url.startsWith(new URL(ACME.apiBaseUrl).origin)) return handle(request);
    const headers = Object.fromEntries(request.headers);
    upstream.sent.push({ body: init?.body, headers, request });
    if (!upstream.answer) return handle(request);
    state.calls.push({ url: request.url, method: request.method, headers, body: "" });
    return upstream.answer(request);
  });
  onTestFinished(() => {
    vi.restoreAllMocks();
  });
  return upstream;
}
