import type { OpenApiDocument } from "./openapi";

type DocLike = Pick<OpenApiDocument, "paths" | "tags">;
const METHODS = ["get", "post", "put", "patch", "delete"] as const;

/** One line per operation: "- `GET /api/teams`: Teams I belong to". */
export function endpointLines(doc: DocLike, tag: string): string[] {
  return Object.entries(doc.paths ?? {}).flatMap(([path, item]) =>
    METHODS.flatMap((method) => {
      const op = item[method];
      if (!op?.tags?.includes(tag)) return [];
      return [`- \`${method.toUpperCase()} ${path}\`${op.summary ? `: ${op.summary}` : ""}`];
    }),
  );
}
