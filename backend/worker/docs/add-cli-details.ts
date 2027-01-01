import type { OpenApiLike } from "../../../cli/src/api/open-api";
import { operations } from "../../../cli/src/api/operations";
import { sample } from "../../../cli/src/api/sample";
import { CLI_COMMANDS } from "../cli/commands";

const camel = (command: string): string =>
  command
    .split(" ")
    .map((word, i) => {
      const c = word.replaceAll(/-(\w)/g, (_m, ch: string) => ch.toUpperCase());
      return i ? c.charAt(0).toUpperCase() + c.slice(1) : c;
    })
    .join("");

/**
 * Gives every operation its operationId, its CLI command (x-cli) and a CLI code sample (x-codeSamples), so the API
 * reference shows the matching `apigate` command next to each endpoint (docs/cli.md).
 */
export function addCliDetails(doc: OpenApiLike): void {
  nameOperations(doc);
  for (const op of operations(doc)) {
    const target = doc.paths?.[op.path]?.[op.method.toLowerCase()];
    if (target) {
      Object.assign(target, {
        "x-codeSamples": [{ lang: "Shell", label: "CLI", source: sample(op) }],
      });
    }
  }
}

function nameOperations(doc: OpenApiLike): void {
  for (const [path, item] of Object.entries(doc.paths ?? {})) {
    for (const [method, op] of Object.entries(item ?? {})) {
      const command = CLI_COMMANDS[`${method.toUpperCase()} ${path}`];
      if (!op || !command) continue;
      Object.assign(op, { operationId: camel(command), "x-cli": { command } });
    }
  }
}
