import { expect, it } from "vitest";

import { runCli } from "../../src/run";
import type { Store } from "../../src/store/store";

function unexpected(): never {
  throw new Error("Unexpected I/O");
}

const noFolder = undefined;

type Transcript = { code: number; events: (string | Store)[] };

async function invoke(args: string[], ...replies: Response[]): Promise<Transcript> {
  const events: Transcript["events"] = [];
  const code = await runCli(args, {
    env: { APIGATE_TOKEN: "fixture" },
    fetch: (url) => {
      if (typeof url !== "string") return unexpected();
      events.push(new URL(url).pathname);
      return Promise.resolve(replies.shift() ?? unexpected());
    },
    out: (text) => {
      events.push(text);
    },
    err: (text) => {
      events.push(text);
    },
    readConfig: () => Promise.resolve({ workspaces: {} }),
    readFolderFile: () => Promise.resolve(noFolder),
    readFile: unexpected,
    readStdin: unexpected,
    writeConfig: (store) => {
      events.push(store);
      return Promise.resolve();
    },
    writeFile: unexpected,
  });
  return { code, events };
}

it("parses the login reply before saving and reads the display email afterwards", async () => {
  const args = ["login", "--token", "fixture"];
  const saved = {
    defaultWorkspace: "default",
    workspaces: { default: { token: "fixture", url: "https://apigate.dev" } },
  };
  const reply = Response.json({ user: { email: "demo@example.test" } });
  expect(await invoke(args, reply)).toEqual({
    code: 0,
    events: ["/api/me", saved, "Signed in as demo@example.test\n"],
  });
  expect(await invoke(args, Response.json({}))).toEqual({
    code: 1,
    events: ["/api/me", saved, "error: Cannot read properties of undefined (reading 'email')\n"],
  });
  const broken = await invoke(args, new Response("{"));
  expect(broken.code).toBe(1);
  expect(broken.events).toEqual(["/api/me", expect.stringMatching(/^error:/)]);
});

it("prefers an exact id to a name and saves before printing the chosen team", async () => {
  const teams = [
    { id: "other", name: "West" },
    { id: "west", name: "Central" },
  ];
  for (const name of ["west", "CENTRAL"]) {
    expect(await invoke(["use", name], Response.json(teams))).toEqual({
      code: 0,
      events: [
        "/api/teams",
        {
          defaultWorkspace: "default",
          workspaces: { default: { team: "west", url: "https://apigate.dev" } },
        },
        "Default team: Central (west)\n",
      ],
    });
  }
});

it("does not save a team on a failed lookup or an unreadable reply", async () => {
  const args = ["use", "x"];
  expect(await invoke(args, Response.json([]))).toEqual({
    code: 1,
    events: ["/api/teams", 'error: No team "x". Your teams: none\n'],
  });
  expect(await invoke(args, Response.json({}))).toEqual({
    code: 1,
    events: ["/api/teams", "error: teams.find is not a function\n"],
  });
  expect(await invoke(args, Response.json([null]))).toEqual({
    code: 1,
    events: ["/api/teams", "error: Cannot read properties of null (reading 'id')\n"],
  });
});

function description(): Response {
  return Response.json({
    paths: {
      "/keys/{teamId}": { get: { "x-cli": { command: "keys" } } },
      "/internal": { post: { "x-cli": false } },
    },
  });
}

it("escapes an automatic team id and stops when the list is ambiguous or malformed", async () => {
  const team = { id: "a/b", name: "East" };
  const replies = [description(), Response.json([team]), Response.json([])];
  expect(await invoke(["keys"], ...replies)).toEqual({
    code: 0,
    events: ["/api/openapi.json", "/api/teams", "/keys/a%2Fb", "[]\n"],
  });
  const teams = [team, { id: "b", name: "West" }];
  expect(await invoke(["keys"], description(), Response.json(teams))).toEqual({
    code: 1,
    events: [
      "/api/openapi.json",
      "/api/teams",
      "error: You are in 2 teams: pass --team <teamId> or run `apigate use <team>`.\n  a/b  East\n  b  West\n",
    ],
  });
  expect(await invoke(["keys"], description(), Response.json(null))).toEqual({
    code: 1,
    events: ["/api/openapi.json", "/api/teams", "error: teams is not iterable\n"],
  });
});

it("keeps the version fallback and reports invalid API descriptions before sending", async () => {
  const help = await invoke(["help"], description());
  expect(help.events[1]).toContain("apigate 1.0.0 (API ?)");
  expect(await invoke(["keys"], Response.json(null))).toEqual({
    code: 1,
    events: ["/api/openapi.json", "error: Cannot read properties of null (reading 'paths')\n"],
  });
  const paths = { "/keys": { get: { "x-cli": { command: 1 } } } };
  expect(await invoke(["keys"], Response.json({ paths }))).toEqual({
    code: 1,
    events: ["/api/openapi.json", "error: command.split is not a function\n"],
  });
});

it("uses referenced schemas and respects a disabled operation", async () => {
  const schema = { $ref: "#/components/schemas/size" };
  const parameters = [{ in: "query", name: "count", schema }];
  const paths = {
    "/list": { get: { "x-cli": { command: "list" }, parameters } },
    "/private": { get: { "x-cli": false } },
  };
  const components = { schemas: { size: { type: ["integer", "null"] } } };
  const result = await invoke(["list", "--count", "abc"], Response.json({ paths, components }));
  expect(result).toEqual({
    code: 1,
    events: ["/api/openapi.json", "error: --count must be a number\n"],
  });
  const hidden = await invoke(["private"], Response.json({ paths, components }));
  expect(hidden.code).toBe(1);
  expect(hidden.events[1]).toContain('Unknown command "private"');
});

it("ignores path metadata and operations without a command when rendering help", async () => {
  const paths = {
    "/keys/{teamId}": {
      summary: "Key management",
      parameters: [{ name: "teamId", in: "path" }],
      servers: [{ url: "https://example.test" }],
      "x-meta": true,
      get: { "x-cli": { command: "keys" } },
    },
    "/internal": { post: { "x-cli": {} } },
    "x-example": "extension",
  };
  const expected = await invoke(["help"], description());
  expect(await invoke(["help"], Response.json({ paths }))).toEqual(expected);
});
