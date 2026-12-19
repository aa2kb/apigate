import { describe, expect, it, vi } from "vitest";
import { consoleShell, isConsolePath } from "./console-shell";

describe("isConsolePath", () => {
  it("covers the app, sign-in and connect-done pages and what is below them", () => {
    for (const path of ["/app", "/app/teams/tm_1/dashboard", "/sign-in", "/sign-in/verify", "/connect/done"]) expect(isConsolePath(path)).toBe(true);
  });
  it("leaves public, unknown and look-alike paths alone", () => {
    for (const path of ["/", "/blog", "/product/endpoints", "/application", "/sign-inx", "/connect", "/nope"]) expect(isConsolePath(path)).toBe(false);
  });
});

describe("consoleShell", () => {
  const html = () => new Response("<html></html>", { status: 200, headers: { "content-type": "text/html" } });

  it("serves the app shell with status 200, uncached and noindex", async () => {
    const fetch = vi.fn(async () => html());
    const res = await consoleShell(new Request("https://app.apigate.dev/app/teams/tm_1/dashboard"), { ASSETS: { fetch } });
    expect(res?.status).toBe(200);
    expect(res?.headers.get("x-robots-tag")).toBe("noindex");
    expect(res?.headers.get("cache-control")).toBe("no-store");
    expect(new URL((fetch.mock.calls[0] as unknown as [Request])[0].url).pathname).toBe("/app-shell");
  });

  it("ignores other paths and other methods", async () => {
    const fetch = vi.fn(async () => html());
    expect(await consoleShell(new Request("https://apigate.dev/nope"), { ASSETS: { fetch } })).toBeNull();
    expect(await consoleShell(new Request("https://apigate.dev/app", { method: "POST" }), { ASSETS: { fetch } })).toBeNull();
    expect(fetch).not.toHaveBeenCalled();
  });

  it("falls through when the shell is not built (vite dev) or there is no asset binding", async () => {
    expect(await consoleShell(new Request("https://apigate.dev/app"), { ASSETS: { fetch: async () => new Response("", { status: 404 }) } })).toBeNull();
    expect(await consoleShell(new Request("https://apigate.dev/app"), {})).toBeNull();
  });

  it("in dev (no built files) answers every page address with index.html, and leaves files and non-page requests alone", async () => {
    const fetch = vi.fn(async () => html());
    const page = await consoleShell(new Request("https://apigate.dev/product/endpoints", { headers: { accept: "text/html" } }), { ASSETS: { fetch } });
    expect(page?.status).toBe(200);
    expect(new URL((fetch.mock.calls[0] as unknown as [Request])[0].url).pathname).toBe("/index.html");
    for (const path of ["/src/main.tsx", "/@vite/client", "/favicon.svg", "/__void/ready"]) {
      expect(await consoleShell(new Request(`https://apigate.dev${path}`, { headers: { accept: "text/html" } }), { ASSETS: { fetch } })).toBeNull();
    }
  });
});
