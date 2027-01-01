import type { OpenAPIHono } from "@hono/zod-openapi";

import type { OpenApiLike } from "../../../cli/src/api/open-api";
import { operations } from "../../../cli/src/api/operations";
import { sample } from "../../../cli/src/api/sample";
import { readApiDocument } from "../../../cli/src/read-api-document";
import { CLI_COMMANDS } from "../cli/commands";
import type { AppEnv } from "../types";
import { PRODUCT_NAME, PRODUCT_SUMMARY, productDetails } from "./about";
import { securitySchemes } from "./security";
import { API_TAGS } from "./tags";

export type OpenApiDocument = ReturnType<OpenAPIHono<AppEnv>["getOpenAPI31Document"]>;

/** The public OpenAPI 3.1 document for every route registered on `app` (served at /api/openapi.json). */
export function openApiDocument(
  app: OpenAPIHono<AppEnv>,
  origin: string,
  appUrl = origin,
): OpenApiDocument {
  const doc = app.getOpenAPI31Document({
    openapi: "3.1.0",
    info: {
      title: `${PRODUCT_NAME} API`,
      version: "1.0.0",
      description: `${PRODUCT_SUMMARY}\n\n${productDetails(origin, appUrl)}`,
    },
    servers: [{ url: origin, description: PRODUCT_NAME }],
    tags: API_TAGS.map((t) => ({ ...t })),
    externalDocs: { url: `${origin}/llms.txt`, description: "llms.txt" },
  });
  doc.components = { ...doc.components, securitySchemes: securitySchemes() };
  // The checked view retains the operation objects, so the extensions reach the public document.
  addCliDetails(readApiDocument(doc));
  return doc;
}

const camel = (command: string): string =>
  command
    .split(" ")
    .map((w, i) => {
      const c = w.replaceAll(/-(\w)/g, (_m, ch: string) => ch.toUpperCase());
      return i ? c.charAt(0).toUpperCase() + c.slice(1) : c;
    })
    .join("");

/**
 * Gives every operation its operationId, its CLI command (x-cli) and a CLI code sample (x-codeSamples), so the API
 * reference shows the matching `apigate` command next to each endpoint (docs/cli.md).
 */
export function addCliDetails(doc: OpenApiLike): void {
  for (const [path, item] of Object.entries(doc.paths ?? {})) {
    for (const [method, op] of Object.entries(item ?? {})) {
      const command = CLI_COMMANDS[`${method.toUpperCase()} ${path}`];
      if (!op || !command) continue;
      Object.assign(op, { operationId: camel(command), "x-cli": { command } });
    }
  }
  for (const op of operations(doc)) {
    const target = doc.paths?.[op.path]?.[op.method.toLowerCase()];
    if (target) {
      Object.assign(target, {
        "x-codeSamples": [{ lang: "Shell", label: "CLI", source: sample(op) }],
      });
    }
  }
}
