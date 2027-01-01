/** In-memory OAuth2 provider + API for tests ("Acme"). Refresh tokens are single use, as with many real providers. */
export const ACME = {
  authorizeUrl: "https://auth.acme.test/authorize",
  tokenUrl: "https://auth.acme.test/token",
  apiBaseUrl: "https://api.acme.test/v1",
  apiKeyHeader: "x-client-id",
  testPath: "me",
};

export type RequestRecord = {
  url: string;
  method: string;
  headers: Record<string, string>;
  body: string;
};
type State = {
  access: string;
  refresh: string;
  validAccess: Set<string>;
  validRefresh: Set<string>;
  issued: number;
  refreshCalls: number;
  failRefresh: boolean;
  expiresIn: number;
  calls: RequestRecord[];
};
type FakeApi = {
  state: State;
  handle: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
};
function issueToken(state: State, expiresIn: number): Response {
  state.issued++;
  state.access = `at${state.issued}`;
  state.refresh = `rt${state.issued}`;
  state.validAccess.add(state.access);
  state.validRefresh.add(state.refresh);
  return Response.json({
    access_token: state.access,
    refresh_token: state.refresh,
    token_type: "Bearer",
    expires_in: expiresIn,
  });
}

function exchangeToken(state: State, form: URLSearchParams): Response {
  if (form.get("client_id") !== "key123" || form.get("client_secret") !== "secret456") {
    return Response.json({ error: "invalid_client" }, { status: 401 });
  }
  if (form.get("grant_type") === "authorization_code") {
    return form.get("code") === "good-code"
      ? issueToken(state, 2_591_999)
      : Response.json(
          { error: "invalid_grant", error_description: "Code expired" },
          { status: 400 },
        );
  }
  state.refreshCalls++;
  const used = form.get("refresh_token") ?? "";
  if (state.failRefresh || !state.validRefresh.has(used)) {
    return Response.json({ error: "invalid_grant" }, { status: 400 });
  }
  state.validRefresh.delete(used); // single use
  return issueToken(state, state.expiresIn);
}

function initialState(): State {
  return {
    access: "",
    refresh: "",
    /** Every live access token / unused refresh token (one per connected integration). */
    validAccess: new Set<string>(),
    validRefresh: new Set<string>(),
    issued: 0,
    refreshCalls: 0,
    failRefresh: false,
    expiresIn: 28_799,
    calls: [],
  };
}
/** Build a provider with isolated access and refresh tokens for one test. */
export function createFakeOAuthApi(): FakeApi {
  const state = initialState();
  async function answerRequest(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
    const req = new Request(input, init);
    const url = new URL(req.url);
    const body = req.method === "GET" || req.method === "HEAD" ? "" : await req.text();
    state.calls.push({
      url: req.url,
      method: req.method,
      headers: Object.fromEntries(req.headers),
      body,
    });
    if (req.url.split("?")[0] === ACME.tokenUrl && req.method === "POST") {
      return exchangeToken(state, new URLSearchParams(body));
    }
    if (!req.url.startsWith(ACME.apiBaseUrl)) return new Response("unknown host", { status: 599 });
    const path = req.url.slice(ACME.apiBaseUrl.length).split("?")[0];

    const bearer = (req.headers.get("authorization") ?? "").replace(/^Bearer /, "");
    const authorized =
      state.validAccess.has(bearer) && req.headers.get(ACME.apiKeyHeader) === "key123";
    if (!authorized) {
      return Response.json({ errors: [{ message: "Unauthorized" }] }, { status: 401 });
    }
    if (path === "/me") {
      return Response.json({ data: { id: 1, name: "Jane Doe", email: "jane@acme.test" } });
    }
    return Response.json(
      {
        echo: {
          method: req.method,
          path,
          query: url.search,
          body,
          contentType: req.headers.get("content-type"),
          cookie: req.headers.get("cookie"),
        },
      },
      { headers: { "x-upstream": "acme", "set-cookie": "upstream=1" } },
    );
  }

  return { state, handle: answerRequest };
}
