/**
 * /llms.txt (https://llmstxt.org): what APIGate is, where the docs are, and every endpoint by tag.
 * Built from the OpenAPI document, so it never drifts from the API.
 */
import { PRODUCT_NAME, PRODUCT_SUMMARY, productDetails } from "./about";
import type { OpenApiDocument } from "./openapi";
import { API_REFERENCE_PATH, CLI_REFERENCE_PATH, DOCS_PATH, OPENAPI_PATH } from "./paths";

type DocLike = Pick<OpenApiDocument, "paths" | "tags">;

const METHODS = ["get", "post", "put", "patch", "delete"] as const;

/** One line per operation: "- `GET /api/teams`: Teams I belong to". */
export function endpointLines(doc: DocLike, tag: string): string[] {
  return Object.entries(doc.paths ?? {}).flatMap(([path, item]) =>
    METHODS.flatMap((method) => {
      const op = item?.[method];
      if (!op?.tags?.includes(tag)) return [];
      return [`- \`${method.toUpperCase()} ${path}\`${op.summary ? `: ${op.summary}` : ""}`];
    }),
  );
}

function endpointSections(doc: DocLike): string[] {
  return (doc.tags ?? []).flatMap((tag) => {
    const lines = endpointLines(doc, tag.name);
    return lines.length > 0
      ? [`### ${tag.name}`, "", ...(tag.description ? [tag.description, ""] : []), ...lines, ""]
      : [];
  });
}

export function llmsTxt(doc: DocLike, origin: string, appUrl = origin): string {
  return [
    `# ${PRODUCT_NAME}`,
    "",
    `> ${PRODUCT_SUMMARY}`,
    "",
    productDetails(origin, appUrl),
    "",
    "## Docs",
    "",
    `- [Documentation](${origin}${DOCS_PATH}/): Guides, setup and troubleshooting`,
    `- [CLI reference](${origin}${CLI_REFERENCE_PATH}/): The apigate command line, every command and flag`,
    `- [API reference](${origin}${API_REFERENCE_PATH}/): Interactive reference for every endpoint, with request and CLI examples`,
    `- [OpenAPI document](${origin}${OPENAPI_PATH}): OpenAPI 3.1 JSON for every endpoint, schemas and auth`,
    "",
    "## Endpoints",
    "",
    ...endpointSections(doc),
    "## Optional",
    "",
    `- [${PRODUCT_NAME}](${appUrl}): Sign in and manage teams, endpoints, authentication and gateway keys`,
    "",
  ].join("\n");
}
