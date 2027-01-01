import { expect, it } from "vitest";

import { CLI_COMMANDS } from "../../../backend/worker/cli/commands";
import { request } from "../../../backend/worker/test/request";
import type { OpenApiLike } from "../../src/api/open-api";
import { operations } from "../../src/api/operations";
import { readApiDocument } from "../../src/read-api-document";
import { LOCAL_COMMANDS } from "../../src/run";
import { TestCli } from "../test-cli";
import { verifyCommands } from "../verify-commands";

async function readDocument(): Promise<OpenApiLike> {
  const reply = await request("/api/openapi.json");
  return readApiDocument(await reply.json());
}

it("maps every operation to one unique command, with operationId, x-cli and x-codeSamples", async () => {
  const document = await readDocument();
  expect(verifyCommands(document)).toBe(Object.keys(CLI_COMMANDS).length);
});

it.each(Object.values(CLI_COMMANDS))("documents apigate %s in help", async (command) => {
  const help = await new TestCli().run("help", ...command.split(" "));
  expect(help.code).toBe(0);
  expect(help.out).toContain(`Usage: apigate ${command}`);
});

it("keeps API commands clear of the local command words and the --workspace flag", async () => {
  for (const { body, command, query } of operations(await readDocument())) {
    const name = command.join(" ");
    expect(LOCAL_COMMANDS, name).not.toContain(command[0]);
    expect(
      [...query, ...body].map(({ flag }) => flag),
      name,
    ).not.toContain("workspace");
  }
});
