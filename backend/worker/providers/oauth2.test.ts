import { describe, expect, it, vi } from "vitest";

import { listProviders } from "./list-providers";
import { genericOAuth2Provider as provider } from "./oauth2";
import { getProvider } from "./registry";
import type { ProviderContext } from "./types";

const ctx: ProviderContext = {
  clientId: "cid",
  clientSecret: "csecret",
  redirectUri: "https://gw.test/tm_a/in_b/api/callback",
  providerConfig: {
    authorizeUrl: "https://auth.acme.test/authorize?prompt=consent",
    tokenUrl: "https://auth.acme.test/token",
    apiBaseUrl: "https://api.acme.test/v1/",
    scope: "read write",
    clientAuth: "basic",
    apiKeyHeader: "x-client-id",
  },
};

describe("generic OAuth2 provider", () => {
  it("keeps existing authorize query params and adds the standard ones", () => {
    const url = new URL(provider.authorizeUrl(ctx, "st"));
    expect(url.searchParams.get("prompt")).toBe("consent");
    expect(url.searchParams.get("scope")).toBe("read write");
    expect(url.searchParams.get("state")).toBe("st");
  });

  it("uses HTTP Basic client auth when configured", async () => {
    const fetcher = vi.fn(async (_u: string | URL | Request, _i?: RequestInit) =>
      Response.json({ access_token: "a", expires_in: 60 }),
    );
    await provider.exchangeCode(ctx, "code", fetcher);
    const init = fetcher.mock.calls[0]?.[1];
    if (!(init?.body instanceof URLSearchParams)) throw new TypeError("Expected an OAuth form");
    expect(new Headers(init.headers).get("authorization")).toBe(`Basic ${btoa("cid:csecret")}`);
    expect(init.body.get("client_secret")).toBeNull();
  });
});

describe("OAuth2 upstream requests", () => {
  it("routes to the API base URL and adds the optional client header", () => {
    expect(provider.upstreamUrl(ctx, "/users", "")).toBe("https://api.acme.test/v1/users");
    const headers = new Headers();
    provider.signRequest(ctx, headers, "tok");
    expect(headers.get("x-client-id")).toBe("cid");
  });

  it.each([
    String.raw`a\..\..\admin`,
    ".\t./admin",
    "%2e%2e/admin",
    "%2E./admin",
    "x/../../admin",
    "..",
    "../v1x",
  ])("refuses %j, which leaves the API base URL", (path) => {
    expect(() => provider.upstreamUrl(ctx, path, "")).toThrow(/API base URL/);
  });

  it("keeps leading slashes and backslashes on the provider's host", () => {
    expect(provider.upstreamUrl(ctx, "//evil.test/x", "")).toBe(
      "https://api.acme.test/v1/evil.test/x",
    );
    expect(provider.upstreamUrl(ctx, String.raw`\\evil.test`, "?a=1")).toBe(
      "https://api.acme.test/v1///evil.test?a=1",
    );
    // Nothing after the router URL: the destination is called exactly as entered.
    expect(provider.upstreamUrl(ctx, "/", "")).toBe("https://api.acme.test/v1");
    expect(provider.upstreamUrl(ctx, "", "?a=1")).toBe("https://api.acme.test/v1?a=1");
    expect(provider.upstreamUrl(ctx, "/x/", "")).toBe("https://api.acme.test/v1/x/");
  });
});

describe("provider configuration", () => {
  it("fails clearly when settings are missing", () => {
    expect(() => provider.authorizeUrl({ ...ctx, providerConfig: {} }, "s")).toThrow(
      /authorizeUrl/,
    );
  });

  it("is the registered provider", () => {
    expect(listProviders().map((x) => x.id)).toEqual(["oauth2"]);
    expect(getProvider("nope")).toBeUndefined();
  });
});
