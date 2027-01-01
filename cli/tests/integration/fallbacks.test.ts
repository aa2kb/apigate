import { channel } from "node:diagnostics_channel";

import { expect, it } from "vitest";

import { runCli } from "../../src/run";
import { configPaths } from "../../src/store/config-paths";
import { readStoreFile } from "../../src/store/read-store-file";

function unavailable(): never {
  throw new Error("Unexpected I/O");
}

it("uses an empty store when the legacy file cannot be read, but surfaces a current file failure", () => {
  const paths = configPaths({}, "/home/example");
  const denied = new Error("private file details");
  const readFileSync = (file: string): never => {
    if (file === paths.file) throw Object.assign(new Error("missing"), { code: "ENOENT" });
    throw denied;
  };
  expect(readStoreFile(paths, { readFileSync })).toEqual({ workspaces: {} });
  expect(() => readStoreFile(paths, { readFileSync: unavailable })).toThrow("Unexpected I/O");
});

async function failedLogin(
  response: Response,
  folder?: string,
): Promise<{ code: number; stderr: string }> {
  let stderr = "";
  const code = await runCli(["login", "--token", "local-fixture"], {
    env: {},
    fetch: () => Promise.resolve(response),
    out: unavailable,
    err: (text) => {
      stderr += text;
    },
    readConfig: () => Promise.resolve({ workspaces: {} }),
    readFolderFile: () => Promise.resolve(folder),
    readFile: unavailable,
    readStdin: unavailable,
    writeConfig: unavailable,
    writeFile: unavailable,
  });
  return { code, stderr };
}

it("keeps the HTTP fallback, body limit and permission exit codes", async () => {
  const limit = 200;
  const longBody = "x".repeat(limit);
  expect(await failedLogin(new Response(`${longBody}extra`, { status: 403 }))).toEqual({
    code: 3,
    stderr: `error: HTTP 403: ${longBody}\n`,
  });
  expect(await failedLogin(new Response(null, { status: 401 }))).toEqual({
    code: 2,
    stderr: "error: HTTP 401\n",
  });
});

it("keeps the cooldown message and retry time", async () => {
  const error = { code: "slug_cooldown", message: "Wait", nextAllowedAt: 0 };
  const response = Response.json({ error }, { status: 429, headers: { "retry-after": "9" } });
  expect(await failedLogin(response)).toEqual({
    code: 1,
    stderr: "error: Wait (slug_cooldown) Next change 1970-01-01T00:00:00.000Z (9 seconds).\n",
  });
});

it("publishes only failure codes for malformed files and API bodies", async () => {
  const events: unknown[] = [];
  const record = (event: unknown): void => {
    events.push(event);
  };
  const diagnostics = channel("apigate.cli.fallback");
  diagnostics.subscribe(record);
  try {
    const paths = configPaths({}, "/home/example");
    readStoreFile(paths, {
      readFileSync(file) {
        if (file === paths.file) throw Object.assign(new Error("missing"), { code: "ENOENT" });
        return "private fixture";
      },
    });
    await failedLogin(new Response("private fixture", { status: 500 }));
    expect(events).toEqual([
      { operation: "readLegacy", code: "INVALID_JSON" },
      { operation: "apiError", code: "INVALID_JSON" },
    ]);
  } finally {
    diagnostics.unsubscribe(record);
  }
});

it("rejects invalid quoted workspace names before signing in", async () => {
  const folder = String.raw`workspace: "bad\q"`;
  expect(await failedLogin(new Response(), folder)).toEqual({
    code: 1,
    stderr: "error: .apigate in this folder: line 1: unreadable value\n",
  });
});
