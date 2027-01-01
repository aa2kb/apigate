import { describe, expect, it } from "vitest";
import { z } from "zod";

import scalarConfig from "../../../../docs/lib/scalar-config.json";
import { readReply } from "../../test/read-reply";
import { request, TEST_ORIGIN } from "../../test/request";
import { endpointLines } from "../endpoint-lines";
import { llmsTxt } from "../llms";

const tag = z.object({ name: z.string() });
const operation = z.object({
  security: z.unknown().optional(),
  tags: z.array(z.string()).optional(),
});
const description = z.object({
  info: z.object({ title: z.string(), description: z.string() }),
  servers: z.array(z.unknown()),
  tags: z.tuple([tag], tag),
  components: z.object({ securitySchemes: z.record(z.string(), z.unknown()) }),
  paths: z.record(z.string(), z.record(z.string(), operation)),
});

async function openapi(): Promise<z.output<typeof description>> {
  return readReply(await request("/api/openapi.json"), description);
}

function security(
  paths: z.output<typeof description>["paths"],
  path: string,
  method: string,
): unknown {
  const endpoint = paths[path]?.[method];
  if (!endpoint) throw new Error(`Missing ${method} ${path}`);
  return endpoint.security;
}

describe("public API docs", () => {
  it("serves the OpenAPI document without a session, with product info, server, tags and auth", async () => {
    const doc = await openapi();
    expect(doc.info.title).toBe("APIGate API");
    expect(doc.info.description).toContain("gateway key");
    expect(doc.servers).toEqual([{ url: TEST_ORIGIN, description: "APIGate" }]);
    expect(doc.tags[0].name).toBe("Gateway");
    expect(Object.keys(doc.components.securitySchemes)).toEqual([
      "session",
      "apiToken",
      "gatewayKey",
    ]);
    expect(security(doc.paths, "/{teamId}/{integrationId}/api/router/{path}", "post")).toEqual([
      { gatewayKey: [] },
    ]);
    expect(security(doc.paths, "/api/teams", "get")).toEqual([{ session: [] }, { apiToken: [] }]);
    expect(security(doc.paths, "/api/teams/{teamId}/keys", "post")).toEqual([
      { session: [] },
      { apiToken: [] },
    ]);
    expect(security(doc.paths, "/api/health", "get")).toBeUndefined();
  });

  it("documents every tagged operation under a known tag", async () => {
    const doc = await openapi();
    const known = new Set(doc.tags.map((entry) => entry.name));
    const used = Object.values(doc.paths).flatMap((item) =>
      Object.values(item).flatMap((entry) => entry.tags ?? []),
    );
    expect(used.filter((name) => !known.has(name))).toEqual([]);
  });
});

describe("reference navigation", () => {
  it("embeds Scalar with its cloud features off", () => {
    const config: Record<string, unknown> = scalarConfig;
    expect(config.url).toBe("/api/openapi.json");
    expect(config.telemetry).toBe(false);
    expect(config.withDefaultFonts).toBe(false);
    expect(config.agent).toEqual({ disabled: true });
    expect(config.mcp).toEqual({ disabled: true });
    expect(config.proxyUrl).toBeUndefined();
    // The matching CLI command is the first example on every operation; curl stays one click away (issue #58).
    expect(config.defaultHttpClient).toEqual({ targetKey: "custom", clientKey: "cli" });
  });

  it("redirects the old /api/docs URL to the API reference on the apex", async () => {
    const res = await request("/api/docs", { redirect: "manual" });
    expect(res.status).toBe(301);
    expect(res.headers.get("location")).toBe(`${TEST_ORIGIN}/docs/api-reference/`);
  });

  it("serves /llms.txt with the product, the docs links and every endpoint", async () => {
    const res = await request("/llms.txt");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/plain");
    const text = await res.text();
    expect(text.startsWith("# APIGate\n\n> APIGate is an API gateway")).toBe(true);
    expect(text).toContain(`- [Documentation](${TEST_ORIGIN}/docs/)`);
    expect(text).toContain(`- [CLI reference](${TEST_ORIGIN}/docs/cli/)`);
    expect(text).toContain(`- [API reference](${TEST_ORIGIN}/docs/api-reference/)`);
    expect(text).toContain(`- [OpenAPI document](${TEST_ORIGIN}/api/openapi.json)`);
    expect(text).toContain("### Gateway");
    expect(text).toContain("- `GET /api/teams`: Teams I belong to");
    expect(text).toContain("- `POST /{teamId}/{integrationId}/api/router/{path}`");
  });
});

describe("llms.txt builder", () => {
  const doc = {
    tags: [{ name: "A", description: "Tag A" }, { name: "Empty" }],
    paths: {
      "/x": {
        get: { tags: ["A"], summary: "Get x", responses: {} },
        delete: { tags: ["B"], responses: {} },
      },
    },
  };

  it("lists only the operations of a tag", () => {
    expect(endpointLines(doc, "A")).toEqual(["- `GET /x`: Get x"]);
    expect(endpointLines(doc, "Empty")).toEqual([]);
  });

  it("skips tags without operations", () => {
    const text = llmsTxt(doc, "https://apigate.dev");
    expect(text).toContain("### A\n\nTag A\n\n- `GET /x`: Get x");
    expect(text).not.toContain("### Empty");
  });
});
