import { expect } from "vitest";

import { CLI_COMMANDS } from "../../backend/worker/cli/commands";
import { cliShapes } from "../../backend/worker/test/cli-shapes";
import type { OpenApiLike } from "../src/api/open-api";
import { operations } from "../src/api/operations";
import { sample } from "../src/api/sample";

function verifyOperation(key: string, operation: unknown, ids: Set<string>): void {
  const command = CLI_COMMANDS[key];
  expect(command, `no CLI command for ${key}`).toBeTypeOf("string");
  if (!command) throw new Error(`Empty CLI command for ${key}`);
  const metadata = cliShapes.command.parse(operation);
  expect(metadata["x-cli"].command).toBe(command);
  const { operationId } = metadata;
  expect(ids.has(operationId), `duplicate operationId ${operationId}`).toBe(false);
  ids.add(operationId);
  const examples = metadata["x-codeSamples"];
  expect(examples).toHaveLength(1);
  expect(examples[0]).toMatchObject({ lang: "Shell", label: "CLI" });
  expect(examples[0].source.startsWith(`apigate ${command}`)).toBe(true);
}

/** Check both directions of the API to CLI mapping, including the webhook opt-out. */
export function verifyCommands(doc: OpenApiLike): number {
  const seen = new Set<string>();
  const ids = new Set<string>();
  for (const [path, item] of Object.entries(doc.paths ?? {})) {
    for (const [method, operation] of Object.entries(item ?? {})) {
      const key = `${method.toUpperCase()} ${path}`;
      if (key === "POST /api/webhooks/clerk") {
        expect(operation?.["x-cli"]).toBe(false);
        expect(operation).not.toHaveProperty("x-codeSamples");
        expect(CLI_COMMANDS[key]).toBeUndefined();
        continue;
      }
      verifyOperation(key, operation, ids);
      seen.add(key);
    }
  }
  expect(
    Object.keys(CLI_COMMANDS).filter((key) => !seen.has(key)),
    "commands without an API operation",
  ).toEqual([]);
  expect(new Set(Object.values(CLI_COMMANDS)).size).toBe(Object.keys(CLI_COMMANDS).length);
  const commands = operations(doc);
  expect(commands).toHaveLength(seen.size);
  for (const entry of commands) expect(sample(entry)).toContain(entry.command.join(" "));
  return seen.size;
}
