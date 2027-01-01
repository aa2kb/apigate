import type { OpenAPIHono } from "@hono/zod-openapi";

import { readApiDocument } from "../../../cli/src/read-api-document";
import type { AppEnv } from "../types";
import { PRODUCT_NAME, PRODUCT_SUMMARY, productDetails } from "./about";
import { addCliDetails } from "./add-cli-details";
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
