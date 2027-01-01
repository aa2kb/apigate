/**
 * The CLI's view of the API: turns an OpenAPI document into one command description per operation.
 * Pure code with no Node or Worker imports, used by the docs (x-codeSamples, /docs/cli) and by the CLI itself,
 * so the commands, the samples and the reference can never disagree.
 */
import { describeOperation } from "./describe-operation.ts";
import type { OpenApiLike } from "./open-api.ts";
import type { Operation } from "./operation.ts";

const METHODS = ["get", "post", "put", "patch", "delete"] as const;

/** Lists every operation that has a command, in document order. */
export function operations(document: OpenApiLike): Operation[] {
  return Object.entries(document.paths ?? {}).flatMap(([path, item]) =>
    METHODS.flatMap((method) => {
      const operation = item?.[method];
      const cli = operation?.["x-cli"];
      if (!operation || typeof cli !== "object" || !cli.command) return [];
      return [describeOperation(document, { command: cli.command, method, operation, path })];
    }),
  );
}
