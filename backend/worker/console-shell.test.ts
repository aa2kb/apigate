import { describe, expect, it, vi } from "vitest";

import { consoleShell, isConsolePath, surfaceOf } from "./console-shell";

const env = { PUBLIC_URL: "https://apigate.dev", APP_URL: "https://app.apigate.dev" };

describe("surfaceOf", () => {
  it("tells the app host from the public host, and one shared host without a separate APP_URL", () => {
    expect(surfaceOf("app.apigate.dev", env)).toBe("app");
    expect(surfaceOf("APP.apigate.dev", env)).toBe("app");
    expect(surfaceOf("apigate.dev", env)).toBe("public");
    expect(surfaceOf("www.apigate.dev", env)).toBe("public");
    expect(surfaceOf("127.0.0.1", { PUBLIC_URL: "http://127.0.0.1:5188", APP_URL: "" })).toBe(
      "single",
    );
    expect(
      surfaceOf("apigate.dev", {
        PUBLIC_URL: "https://apigate.dev",
        APP_URL: "https://apigate.dev/",
      }),
    ).toBe("single");
  });
});

describe("isConsolePath", () => {
  it("covers welcome, teams, sign-in and connect-done and what is below them", () => {
    for (const path of [
      "/welcome",
      "/teams",
      "/teams/tm_1/dashboard",
      "/sign-in",
      "/sign-in/verify",
      "/connect/done",
    ]) {
      expect(isConsolePath(path, "app")).toBe(true);
      expect(isConsolePath(path, "single")).toBe(true);
    }
  });
  it("owns the root only on the app host", () => {
    expect(isConsolePath("/", "app")).toBe(true);
    expect(isConsolePath("/", "single")).toBe(false);
    expect(isConsolePath("/", "public")).toBe(false);
  });
  it("has no /app route and no pages on the public host", () => {
    for (const surface of ["app", "single", "public"] as const) {
      for (const path of ["/app", "/app/", "/app/teams/tm_1/dashboard", "/application"]) {
        expect(isConsolePath(path, surface)).toBe(false);
      }
    }
    for (const path of ["/sign-in", "/teams/tm_1/dashboard", "/connect/done"]) {
      expect(isConsolePath(path, "public")).toBe(false);
    }
  });
  it("leaves public, unknown and look-alike paths alone", () => {
    for (const path of [
      "/blog",
      "/product/endpoints",
      "/sign-inx",
      "/teamsx",
      "/connect",
      "/nope",
    ]) {
      expect(isConsolePath(path, "app")).toBe(false);
    }
  });
});

describe("consoleShell", () => {
  const html = (): Response =>
    new Response("<html></html>", { status: 200, headers: { "content-type": "text/html" } });

  it("serves the app shell with status 200, uncached and noindex", async () => {
    const fetch = vi.fn(async () => html());
    const res = await consoleShell(new Request("https://app.apigate.dev/teams/tm_1/dashboard"), {
      ...env,
      ASSETS: { fetch },
    });
    expect(res?.status).toBe(200);
    expect(res?.headers.get("x-robots-tag")).toBe("noindex");
    expect(res?.headers.get("cache-control")).toBe("no-store");
    expect(new URL((fetch.mock.calls[0] as unknown as [Request])[0].url).pathname).toBe(
      "/app-shell",
    );
  });

  it("ignores other paths and other methods", async () => {
    const fetch = vi.fn(async () => html());
    expect(
      await consoleShell(new Request("https://apigate.dev/nope"), { ASSETS: { fetch } }),
    ).toBeNull();
    expect(
      await consoleShell(new Request("https://apigate.dev/sign-in", { method: "POST" }), {
        ASSETS: { fetch },
      }),
    ).toBeNull();
    expect(fetch).not.toHaveBeenCalled();
  });

  it("serves the app root on the app host and leaves the public host's root and console paths to the static files", async () => {
    const fetch = vi.fn(async () => html());
    expect(
      (await consoleShell(new Request("https://app.apigate.dev/"), { ...env, ASSETS: { fetch } }))
        ?.status,
    ).toBe(200);
    for (const path of ["/", "/sign-in", "/teams/tm_1/dashboard"]) {
      expect(
        await consoleShell(new Request(`https://apigate.dev${path}`), {
          ...env,
          ASSETS: { fetch },
        }),
      ).toBeNull();
    }
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("answers /app and the public pages on the app host with the real 404 page, and leaves files alone", async () => {
    const fetch = vi.fn(async () => html());
    for (const path of [
      "/app",
      "/app/",
      "/app/teams/tm_1/dashboard?q=1",
      "/blog",
      "/product/endpoints",
    ]) {
      const res = await consoleShell(new Request(`https://app.apigate.dev${path}`), {
        ...env,
        ASSETS: { fetch },
      });
      expect(res?.status).toBe(404);
      expect(res?.headers.get("x-robots-tag")).toBe("noindex");
    }
    expect(new URL((fetch.mock.calls[0] as unknown as [Request])[0].url).pathname).toBe("/404");
    for (const path of ["/favicon.svg", "/assets/index.js", "/robots.txt"]) {
      expect(
        await consoleShell(new Request(`https://app.apigate.dev${path}`), {
          ...env,
          ASSETS: { fetch },
        }),
      ).toBeNull();
    }
  });

  it("leaves /app on the public and single hosts to the real 404 page", async () => {
    const fetch = vi.fn(async () => html());
    expect(
      await consoleShell(new Request("https://apigate.dev/app"), { ...env, ASSETS: { fetch } }),
    ).toBeNull();
    expect(
      await consoleShell(new Request("http://127.0.0.1:5188/app/teams/tm_1"), {
        PUBLIC_URL: "http://127.0.0.1:5188",
        ASSETS: { fetch },
      }),
    ).toBeNull();
    expect(fetch).not.toHaveBeenCalled();
  });

  it("falls through when the shell is not built (vite dev) or there is no asset binding", async () => {
    expect(
      await consoleShell(new Request("https://apigate.dev/sign-in"), {
        ASSETS: { fetch: async () => new Response("", { status: 404 }) },
      }),
    ).toBeNull();
    expect(await consoleShell(new Request("https://apigate.dev/sign-in"), {})).toBeNull();
  });

  it("in dev (no built files) answers every page address with index.html, and leaves files and non-page requests alone", async () => {
    const fetch = vi.fn(async () => html());
    const page = await consoleShell(
      new Request("https://apigate.dev/product/endpoints", { headers: { accept: "text/html" } }),
      { ASSETS: { fetch } },
    );
    expect(page?.status).toBe(200);
    expect(new URL((fetch.mock.calls[0] as unknown as [Request])[0].url).pathname).toBe(
      "/index.html",
    );
    for (const path of ["/src/main.tsx", "/@vite/client", "/favicon.svg", "/__void/ready"]) {
      expect(
        await consoleShell(
          new Request(`https://apigate.dev${path}`, { headers: { accept: "text/html" } }),
          { ASSETS: { fetch } },
        ),
      ).toBeNull();
    }
  });
});
