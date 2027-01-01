import { expect, it } from "vitest";

import { runCli } from "../../src/run";

function unexpected(): never {
  throw new Error("Unexpected file access");
}

const paths = {
  "/image": {
    put: {
      "x-cli": { command: "upload" },
      requestBody: { content: { "image/png": {} } },
    },
  },
  "/gateway": {
    post: { "x-cli": { command: "gateway" }, security: [{ gatewayKey: [] }] },
  },
  "/values": {
    post: {
      "x-cli": { command: "values" },
      parameters: [{ in: "query", name: "size", schema: { type: "number" } }],
      requestBody: {
        content: { "application/json": { schema: { properties: { count: { type: "number" } } } } },
      },
    },
  },
};

async function request(
  args: string[],
  folder?: string,
): Promise<{ body: unknown; code: number; stderr: string }> {
  let body: unknown;
  let stderr = "";
  const code = await runCli(args, {
    env: { APIGATE_GATEWAY_KEY: "local-fixture" },
    fetch: (input, init) => {
      if (typeof input === "string" && input.endsWith("/api/openapi.json")) {
        return Promise.resolve(Response.json({ paths }));
      }
      body = init?.body;
      return Promise.resolve(Response.json({}));
    },
    out: (text) => {
      expect(text.trim()).toBe("{}");
    },
    err: (text) => {
      stderr += text;
    },
    readConfig: () => Promise.resolve({ workspaces: {} }),
    readFolderFile: () => Promise.resolve(folder),
    readFile: () => Promise.resolve(new TextEncoder().encode("[abc]").subarray(1, 4)),
    readStdin: unexpected,
    writeConfig: unexpected,
    writeFile: unexpected,
  });
  return { body, code, stderr };
}

it("uploads only the bytes in the selected file view", async () => {
  const result = await request(["upload", "--file", "photo.png"]);
  expect(result).toEqual({ code: 0, stderr: "", body: new TextEncoder().encode("abc") });
});

it("keeps literal, file and empty gateway bodies distinct", async () => {
  for (const [data, body] of [
    ["hello", "hello"],
    ["@file", "abc"],
    ["", null],
  ]) {
    const result = await request(["gateway", "--data", data ?? ""]);
    expect(result).toEqual({ code: 0, stderr: "", body });
  }
});

it("reports query and body parsing errors before sending a request", async () => {
  for (const flag of ["--size", "--count"]) {
    const result = await request(["values", flag, "bad"]);
    expect(result).toEqual({
      code: 1,
      stderr: `error: ${flag} must be a number\n`,
      body: undefined,
    });
  }
});

it("stops before uploading if the selected workspace is unknown", async () => {
  const result = await request(["upload", "--file", "photo.png"], "workspace: missing");
  expect(result.code).toBe(1);
  expect(result.stderr).toContain("missing");
  expect(result.body).toBeUndefined();
});
