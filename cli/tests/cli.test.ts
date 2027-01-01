import { describe, expect, it, vi } from "vitest";

import { CLI_COMMANDS } from "../../backend/worker/cli/commands";
import { readReply } from "../../backend/worker/test/read-reply";
import { readTeams } from "../../backend/worker/test/read-teams";
import { replyShapes } from "../../backend/worker/test/reply-shapes";
import { request, TEST_ORIGIN } from "../../backend/worker/test/request";
import { signIn } from "../../backend/worker/test/sign-in";
import { teamWithRoles } from "../../backend/worker/test/team";
import { operations, sample } from "../src/model";
import type { OpenApiLike } from "../src/model";
import { LOCAL_COMMANDS, runCli } from "../src/run";
import type { Config, Io, Store } from "../src/run";
import { newToken } from "./new-token";
import { pickEntry } from "./pick-entry";

vi.mock("../../backend/worker/email/send", async () =>
  (await import("../../backend/worker/test/fake-email")).fakeEmailModule(),
);

const json = async (res: Response) => await res.json();

/** The CLI wired to the real app: same code path as production, no network. */
function cli(
  env: Record<string, string> = {},
  files: Record<string, Uint8Array> = {},
  stdin = "",
  folder?: string,
) {
  let out = "";
  let err = "";
  let store: Store = { workspaces: {} };
  let requests = 0;
  const written: Record<string, Uint8Array> = {};
  const io: Io = {
    fetch: async (input, init) => {
      requests++;
      const url = new URL(String(input));
      const headers = Object.fromEntries(new Headers(init?.headers));
      return request(`${url.pathname}${url.search}`, {
        method: init?.method ?? "GET",
        headers,
        body: init?.body ?? null,
      });
    },
    env: { APIGATE_URL: TEST_ORIGIN, ...env },
    out: (t) => void (out += t),
    err: (t) => void (err += t),
    readConfig: async () => store,
    writeConfig: async (s) => void (store = s),
    readFolderFile: async () => folder,
    readFile: async (file) => pickEntry(files, file),
    writeFile: async (p, d) => void (written[p] = d),
    readStdin: async () => stdin,
  };
  return {
    run: async (...argv: string[]) => {
      out = "";
      err = "";
      const code = await runCli(argv, io);
      return { code, out, err, json: () => JSON.parse(out) };
    },
    /** The saved sign-in of the default workspace. */
    config: (): Config => store.workspaces[store.defaultWorkspace ?? "default"] ?? {},
    store: () => store,
    saved: (name: string): Config => pickEntry(store.workspaces, name),
    setStore: (s: Store) => void (store = s),
    setFolder: (text: string | undefined) => void (folder = text),
    requests: () => requests,
    written,
  };
}

describe("API parity: every operation has a command and a CLI sample", () => {
  it("maps every operation to one unique command, with operationId, x-cli and x-codeSamples", async () => {
    const doc = (await json(await request("/api/openapi.json"))) as OpenApiLike;
    const seen = new Set<string>();
    const ids = new Set<string>();
    for (const [path, item] of Object.entries(doc.paths ?? {})) {
      for (const [method, op] of Object.entries(item ?? {})) {
        const key = `${method.toUpperCase()} ${path}`;
        const o = op as any;
        if (key === "POST /api/webhooks/clerk") {
          expect(o["x-cli"]).toBe(false);
          expect(o["x-codeSamples"]).toBeUndefined();
          expect(CLI_COMMANDS[key]).toBeUndefined();
          continue;
        }
        expect(CLI_COMMANDS[key], `no CLI command for ${key}`).toBeTruthy();
        expect(o["x-cli"].command).toBe(CLI_COMMANDS[key]);
        expect(ids.has(o.operationId), `duplicate operationId ${o.operationId}`).toBe(false);
        ids.add(o.operationId);
        expect(o["x-codeSamples"]).toHaveLength(1);
        expect(o["x-codeSamples"][0]).toMatchObject({ lang: "Shell", label: "CLI" });
        expect(o["x-codeSamples"][0].source.startsWith(`apigate ${CLI_COMMANDS[key]}`)).toBe(true);
        seen.add(key);
      }
    }
    expect(
      Object.keys(CLI_COMMANDS).filter((k) => !seen.has(k)),
      "commands without an API operation",
    ).toEqual([]);
    expect(new Set(Object.values(CLI_COMMANDS)).size).toBe(Object.keys(CLI_COMMANDS).length);
    const ops = operations(doc);
    expect(ops).toHaveLength(seen.size);
    for (const op of ops) expect(sample(op)).toContain(op.command.join(" "));
  });

  it("documents the CLI command of every endpoint in help", async () => {
    const c = cli();
    for (const command of Object.values(CLI_COMMANDS)) {
      const res = await c.run("help", ...command.split(" "));
      expect(res.code, command).toBe(0);
      expect(res.out).toContain(`Usage: apigate ${command}`);
    }
  });
});

describe("the CLI against the real app", () => {
  it("signs in with a token, then shows the same data as the API", async () => {
    const ana = await signIn("cli-ana@example.com", "Ana", "Lopez");
    await request("/api/onboarding", { method: "POST", as: ana.as });
    const token = await newToken(ana.as);
    const c = cli();
    expect((await c.run("me", "show")).code).toBe(2); // not signed in yet
    const login = await c.run("login", "--token", token);
    expect(login.out).toBe("Signed in as cli-ana@example.com\n");
    expect(c.config()).toMatchObject({ token, url: TEST_ORIGIN });
    expect((await c.run("me", "show", "--url", "https://other.example")).code).toBe(2);
    expect((await c.run("use", "Other", "--url", "https://other.example")).code).toBe(2);
    expect((await c.run("me", "show", "--url", "http://other.example")).err).toContain(
      "HTTPS origin",
    );
    expect((await c.run("me", "show", "--url", `${TEST_ORIGIN}/`)).code).toBe(0);
    const viaApi = await readTeams(ana.as);
    expect((await c.run("teams", "list")).json()).toEqual(viaApi);
    const other = cli({ APIGATE_TOKEN: token });
    expect((await other.run("use", viaApi[0].id)).code).toBe(0);
    expect(other.config()).toEqual({ team: viaApi[0].id, url: TEST_ORIGIN });
    expect((await other.run("use", "--url", "https://other.example")).out).toContain(
      "No default team",
    );
    delete c.config().url;
    expect((await c.run("me", "show", "--url", "https://apigate.dev")).code).toBe(2);
    expect((await c.run("login", "--token", token)).code).toBe(0);
    expect((await c.run("me", "show")).json().user.email).toBe("cli-ana@example.com");
    expect((await c.run("teams", "list", "--output", "table")).out).toContain("name");
    expect((await c.run("logout")).out).toBe("Signed out.\n");
    expect(c.config().token).toBeUndefined();
  });

  it("creates and revokes tokens and keys; revoked tokens stop working at once", async () => {
    const ana = await signIn("cli-bo@example.com", "Bo", "Kim");
    const onboarding = await request("/api/onboarding", { method: "POST", as: ana.as });
    const { createdTeam } = await readReply(onboarding, replyShapes.onboarding);
    const token = await newToken(ana.as);
    const c = cli({ APIGATE_TOKEN: token });

    const made = (await c.run("tokens", "create", "--name", "second")).json();
    expect(made.token).toMatch(/^apt_/);
    expect(made.record.name).toBe("second");
    expect(JSON.stringify((await c.run("tokens", "list")).json())).not.toContain(made.token);

    const key = (await c.run("keys", "create", "--name", "ci", "--team", createdTeam.id)).json();
    expect(key.key).toMatch(/^sgw_/);
    expect((await c.run("keys", "list")).json()).toHaveLength(1); // the only team is picked automatically
    expect((await c.run("keys", "delete", key.record.id)).json()).toEqual({ ok: true });

    const gone = cli({ APIGATE_TOKEN: made.token });
    expect((await gone.run("tokens", "delete", made.record.id)).json()).toEqual({ ok: true });
    const after = await gone.run("me", "show");
    expect(after.code).toBe(2);
    expect(after.err).toContain("Sign in required");
  });

  it("gives the same denial as the API for the same identity", async () => {
    const t = await teamWithRoles("cli-roles");
    const memberToken = await newToken(t.member.as);
    const viaApi = await request(`/api/teams/${t.teamId}/keys`, {
      method: "POST",
      as: t.member.as,
      json: { name: "x" },
    });
    expect(viaApi.status).toBe(403);
    const apiMessage = (await readReply(viaApi, replyShapes.failure)).error;
    const c = cli({ APIGATE_TOKEN: memberToken });
    const res = await c.run("keys", "create", "--name", "x", "--team", t.teamId);
    expect(res.code).toBe(3);
    expect(res.err).toBe(`error: ${apiMessage.message} (${apiMessage.code})\n`);
    // an outsider cannot see the team at all, in the API or in the CLI
    const outsider = cli({ APIGATE_TOKEN: await newToken(t.outsider.as) });
    expect((await outsider.run("keys", "list", "--team", t.teamId)).code).toBe(1);
    expect((await request(`/api/teams/${t.teamId}/keys`, { as: t.outsider.as })).status).toBe(404);
    // the owner can
    const owner = cli({ APIGATE_TOKEN: await newToken(t.owner.as) });
    expect((await owner.run("keys", "create", "--name", "x", "--team", t.teamId)).code).toBe(0);
  });

  it("rejects bad input before sending and explains it", async () => {
    const ana = await signIn("cli-cy@example.com", "Cy", "Ng");
    await request("/api/onboarding", { method: "POST", as: ana.as });
    const c = cli({ APIGATE_TOKEN: await newToken(ana.as) });
    const missing = await c.run("keys", "create");
    expect(missing.code).toBe(1);
    expect(missing.err).toBe("error: Missing --name\n");
    expect((await c.run("tokens", "create", "--name", "x", "--expires-at", "soon")).err).toContain(
      "must be a number",
    );
    expect((await c.run("nope")).err).toContain('Unknown command "nope"');
    expect((await c.run("keys", "delete")).err).toContain("<keyId>");
    expect((await c.run("keys", "create", "--help")).out).toContain("Usage: apigate keys create");
    const server = await c.run("teams", "rename", "--name", " ", "--team", "tm_xxxxxxxxxxxxxxxx");
    expect(server.code).toBe(1);
  });

  it("uploads and downloads a profile photo and reads public endpoints without a token", async () => {
    const ana = await signIn("cli-di@example.com", "Di", "Vu");
    await request("/api/onboarding", { method: "POST", as: ana.as });
    const webp = new Uint8Array([
      0x52, 0x49, 0x46, 0x46, 4, 0, 0, 0, 0x57, 0x45, 0x42, 0x50, 1, 2, 3, 4,
    ]);
    const c = cli({ APIGATE_TOKEN: await newToken(ana.as) }, { "./me.webp": webp });
    const set = (await c.run("me", "avatar", "set", "--file", "./me.webp")).json();
    expect(set.imageUrl).toMatch(/^\/api\/avatars\//);
    const [, , , userId, file] = set.imageUrl.split("/");
    const noToken = cli();
    expect((await noToken.run("health")).json()).toEqual({ status: "ok", database: true });
    const got = await noToken.run("me", "avatar", "get", userId, file, "--out", "./got.webp");
    expect(got.out).toBe("Saved ./got.webp\n");
    expect(c.written).toEqual({});
    expect(noToken.written["./got.webp"]).toEqual(webp);
    expect((await c.run("me", "avatar", "delete")).json()).toEqual({ ok: true });
  });

  it("uses team roles, reservations, timers and files through the CLI", async () => {
    const t = await teamWithRoles("cli-brand");
    const image = new TextEncoder().encode(
      '<svg xmlns="http://www.w3.org/2000/svg"><rect width="10" height="10"/></svg>',
    );
    const clientOf = async (as: string): Promise<ReturnType<typeof cli>> =>
      cli({ APIGATE_TEAM: t.teamId, APIGATE_TOKEN: await newToken(as) }, { "mark.svg": image });
    const [owner, admin, member, outsider] = await Promise.all([
      clientOf(t.owner.as),
      clientOf(t.admin.as),
      clientOf(t.member.as),
      clientOf(t.outsider.as),
    ]);
    const id = `gw_${t.teamId.slice(3)}`;
    const save = [
      "branding",
      "set",
      "--public-header",
      "false",
      "--accent-color",
      "#223344",
      "--header-text",
      "#ffffff",
      "--header-background",
      "#000000",
    ];
    const share = ["sharing", "show", "--kind", "gateways", "--ids", id];
    expect((await outsider.run(...share)).code).toBe(1);
    expect((await member.run(...share)).json().memberCount).toBe(3);
    expect((await member.run(...save)).code).toBe(3);
    expect((await admin.run(...save)).json()).toMatchObject({
      publicHeader: false,
      accentColor: "#223344",
    });
    expect((await member.run("branding", "show")).json().can.edit).toBe(false);
    const setLogo = ["branding", "logo", "set", "--file", "mark.svg"];
    expect((await member.run(...setLogo)).code).toBe(3);
    const { logoUrl } = (await owner.run(...setLogo)).json();
    const pub = cli();
    expect(
      (await pub.run("branding", "logo", "get", logoUrl.split("/").pop(), "--out", "copy.svg"))
        .code,
    ).toBe(0);
    expect(pub.written["copy.svg"]).toEqual(image);
    expect((await admin.run("branding", "logo", "delete")).json().logoUrl).toBeNull();
    expect((await owner.run("branding", "reset")).json().customColors).toBe(false);
    expect(
      (await admin.run("domains", "check-slug", "--slug", "aP1GATE-login")).json().available,
    ).toBe(false);
    const change = ["domains", "set-slug", "--slug"];
    expect((await admin.run(...change, "aP1GATE-login")).err).toContain("reserved");
    expect((await member.run(...change, "norwood-cli")).code).toBe(3);
    const first = (await owner.run(...change, "norwood-cli")).json();
    expect((await member.run("domains", "address")).json().nextAllowedAt).toBe(first.nextAllowedAt);
    expect((await admin.run(...change, "norwood-next")).err).toContain(
      new Date(first.nextAllowedAt).toISOString(),
    );
  });

  it("creates, edits and filters gateways through real CLI arguments with team roles", async () => {
    const t = await teamWithRoles("cli-gateways");
    const runAs = async (as: string) => {
      const c = cli({ APIGATE_TOKEN: await newToken(as) });
      return (...args: string[]) => c.run(...args, "--team", t.teamId);
    };
    const run = await runAs(t.owner.as);
    const primary = (await run("gateways", "list")).json()[0];
    const key = (await run("keys", "create", "--name", "reporter")).json().record;
    const ids = JSON.stringify([key.id]);
    const created = await run(
      "gateways",
      "create",
      "--name",
      "Partners",
      "--key-ids",
      ids,
      "--endpoint-ids",
      "[]",
    );
    expect(created.err).toBe("");
    const other = created.json();
    expect(other.keyIds).toEqual([key.id]);
    expect((await run("gateways", "update", other.id, "--name", "External")).json().keyIds).toEqual(
      [key.id],
    );
    const { slug, gatewayOrigin, nextAllowedAt, ...custom } = (
      await run("domains", "list", "--gateway-id", other.id)
    ).json();
    expect(slug).toBe(other.slug);
    expect((await run("domains", "address", "--gateway-id", other.id)).json()).toEqual({
      slug,
      gatewayOrigin,
      nextAllowedAt,
      teamHost: custom.teamHost,
    });
    expect((await run("domains", "custom", "--gateway-id", other.id)).json()).toEqual(custom);
    expect(
      (await run("keys", "gateways", key.id, "--gateway-ids", JSON.stringify([primary.id]))).code,
    ).toBe(0);
    const member = await runAs(t.member.as);
    expect(
      (await member("gateways", "network", "--gateway-id", other.id)).json().gateways,
    ).toMatchObject([{ name: "External", keyIds: [] }]);
    expect((await member("gateways", "update", other.id, "--name", "Forbidden")).code).toBe(3);
    const outsider = await runAs(t.outsider.as);
    expect((await outsider("gateways", "network", "--gateway-id", other.id)).code).toBe(1);
  });

  it("calls the router with a gateway key", async () => {
    const t = await teamWithRoles("cli-call");
    const owner = cli({ APIGATE_TOKEN: await newToken(t.owner.as) });
    const key = (await owner.run("keys", "create", "--name", "r", "--team", t.teamId)).json().key;
    const res = await owner.run(
      "call",
      "in_aaaaaaaaaaaaaaaa",
      "v1/me",
      "--team",
      t.teamId,
      "--key",
      key,
    );
    expect(res.code).toBe(1); // no such endpoint: same as the router answers
    expect(res.err).toContain("HTTP 404");
    const noKey = await owner.run("call", "in_aaaaaaaaaaaaaaaa", "v1/me", "--team", t.teamId);
    expect(noKey.code).toBe(2);
  });
});

describe("workspaces: several saved sign-ins side by side", () => {
  it("keeps API commands clear of the local command words and the --workspace flag", async () => {
    const doc = (await json(await request("/api/openapi.json"))) as OpenApiLike;
    for (const op of operations(doc)) {
      expect(LOCAL_COMMANDS, op.command.join(" ")).not.toContain(op.command[0]);
      expect(
        [...op.query, ...op.body].map((f) => f.flag),
        op.command.join(" "),
      ).not.toContain("workspace");
    }
  });

  it("runs each workspace as its own person and team, chosen by flag, environment, folder file or default", async () => {
    const ana = await signIn("ws-ana@example.com", "Ana", "Ws");
    const bo = await signIn("ws-bo@example.com", "Bo", "Ws");
    await request("/api/onboarding", { method: "POST", as: ana.as });
    await request("/api/onboarding", { method: "POST", as: bo.as });
    const anaToken = await newToken(ana.as);
    const boToken = await newToken(bo.as);
    const anaTeams = await readTeams(ana.as);
    const boTeams = await json(await request("/api/teams", { as: bo.as }));
    const c = cli();

    expect((await c.run("login", "--workspace", "acme", "--token", anaToken)).out).toBe(
      "Signed in as ws-ana@example.com\n",
    );
    expect((await c.run("login", "--workspace", "beta", "--token", boToken)).code).toBe(0);
    // The first saved workspace becomes the default; later ones do not change it.
    expect(c.store().defaultWorkspace).toBe("acme");
    expect(Object.keys(c.store().workspaces).sort()).toEqual(["acme", "beta"]);

    expect((await c.run("teams", "list", "--workspace", "acme")).json()).toEqual(anaTeams);
    expect((await c.run("teams", "list", "--workspace", "beta")).json()).toEqual(boTeams);
    expect((await c.run("teams", "list")).json()).toEqual(anaTeams);

    // Precedence: flag, then APIGATE_WORKSPACE, then the folder file, then the default.
    c.setFolder("workspace: beta\n");
    expect((await c.run("me", "show")).json().user.email).toBe("ws-bo@example.com");
    expect((await c.run("me", "show", "--workspace", "acme")).json().user.email).toBe(
      "ws-ana@example.com",
    );
    const env = cli({ APIGATE_WORKSPACE: "acme" }, {}, "", "workspace: beta");
    env.setStore(c.store());
    expect((await env.run("me", "show")).json().user.email).toBe("ws-ana@example.com");
    expect((await env.run("me", "show", "--workspace", "beta")).json().user.email).toBe(
      "ws-bo@example.com",
    );
    // An explicit token still wins over any saved one.
    expect((await c.run("me", "show", "--token", anaToken)).json().user.email).toBe(
      "ws-ana@example.com",
    );

    // Each workspace keeps its own default team.
    c.setFolder(undefined);
    expect((await c.run("use", anaTeams[0].name, "--workspace", "acme")).code).toBe(0);
    expect(c.saved("acme").team).toBe(anaTeams[0].id);
    expect(c.saved("beta").team).toBeUndefined();
    expect((await c.run("teams", "show", "--workspace", "acme")).json().id).toBe(anaTeams[0].id);

    const current = (await c.run("workspaces", "current", "--workspace", "beta")).json();
    expect(current).toEqual({
      workspace: "beta",
      source: "flag",
      url: TEST_ORIGIN,
      team: null,
      token: `${boToken.slice(0, 8)}…`,
      tokenSource: "workspace",
    });
    const list = (await c.run("workspaces", "list")).json();
    expect(list.map((w: any) => [w.name, w.default])).toEqual([
      ["acme", true],
      ["beta", false],
    ]);
    expect(JSON.stringify(list)).not.toContain(anaToken);
    expect(JSON.stringify(list)).not.toContain(boToken);

    expect((await c.run("workspaces", "use", "beta")).out).toBe("Default workspace: beta\n");
    expect((await c.run("me", "show")).json().user.email).toBe("ws-bo@example.com");
    expect((await c.run("logout", "--workspace", "acme")).code).toBe(0);
    expect(c.saved("acme").token).toBeUndefined();
    expect(c.saved("beta").token).toBe(boToken);
    expect((await c.run("me", "show", "--workspace", "acme")).code).toBe(2);
    expect((await c.run("workspaces", "remove", "beta")).code).toBe(0);
    expect(c.store().defaultWorkspace).toBeUndefined();
    expect(Object.keys(c.store().workspaces)).toEqual(["acme"]);
  });

  it("stops before sending anything when the choice is unknown, broken or contradicts itself", async () => {
    const ana = await signIn("ws-cy@example.com", "Cy", "Ws");
    await request("/api/onboarding", { method: "POST", as: ana.as });
    const token = await newToken(ana.as);
    const teams = await readTeams(ana.as);
    const c = cli();
    await c.run("login", "--workspace", "acme", "--token", token);
    await c.run("use", teams[0].id, "--workspace", "acme");
    const before = c.requests();

    const unknown = await c.run("teams", "list", "--workspace", "nope");
    expect(unknown.code).toBe(1);
    expect(unknown.err).toContain('No workspace "nope". Saved workspaces: acme.');
    expect((await cli({ APIGATE_WORKSPACE: "nope" }).run("teams", "list")).err).toContain(
      'No workspace "nope"',
    );
    expect((await c.run("teams", "list", "--workspace")).err).toContain("--workspace needs a name");
    expect((await c.run("teams", "list", "--workspace", "../x")).err).toContain(
      "not a valid workspace name",
    );

    c.setFolder("workspace: nope\n");
    expect((await c.run("teams", "list")).err).toContain('No workspace "nope"');
    for (const broken of [
      "profile: acme\n",
      "workspace: acme\ntoken: apt_x\n",
      "workspace:\n  - acme\n",
      "\tworkspace: acme",
    ]) {
      c.setFolder(broken);
      const res = await c.run("teams", "list");
      expect(res.code, broken).toBe(1);
      expect(res.err, broken).toContain(".apigate in this folder");
    }
    c.setFolder(undefined);

    const conflict = await c.run(
      "teams",
      "show",
      "--workspace",
      "acme",
      "--team",
      "tm_bbbbbbbbbbbbbbbb",
    );
    expect(conflict.code).toBe(1);
    expect(conflict.err).toContain(`uses team ${teams[0].id}`);
    const otherServer = await c.run(
      "teams",
      "list",
      "--workspace",
      "acme",
      "--url",
      "https://other.example",
    );
    expect(otherServer.err).toContain("is saved for");
    expect(c.requests()).toBe(before);

    // The same team still works.
    expect((await c.run("teams", "show", "--workspace", "acme", "--team", teams[0].id)).code).toBe(
      0,
    );
  });

  it("keeps each workspace's gateway key to itself", async () => {
    const t = await teamWithRoles("ws-call");
    const ownerToken = await newToken(t.owner.as);
    const owner = cli({ APIGATE_TOKEN: ownerToken });
    const key = (await owner.run("keys", "create", "--name", "r", "--team", t.teamId)).json().key;
    const c = cli();
    expect(
      (await c.run("login", "--workspace", "gw", "--token", ownerToken, "--gateway-key", key)).code,
    ).toBe(0);
    expect((await c.run("login", "--workspace", "plain", "--token", ownerToken)).code).toBe(0);
    expect(c.saved("gw").gatewayKey).toBe(key);
    const withKey = await c.run(
      "call",
      "in_aaaaaaaaaaaaaaaa",
      "v1/me",
      "--team",
      t.teamId,
      "--workspace",
      "gw",
    );
    expect(withKey.err).toContain("HTTP 404"); // the key was accepted; there is no such endpoint
    const withoutKey = await c.run(
      "call",
      "in_aaaaaaaaaaaaaaaa",
      "v1/me",
      "--team",
      t.teamId,
      "--workspace",
      "plain",
    );
    expect(withoutKey.code).toBe(2);
    expect(withoutKey.err).toContain("No gateway key");
    expect((await c.run("login", "--workspace", "plain", "--gateway-key", key)).out).toBe(
      "Saved the gateway key.\n",
    );
    expect(c.store().workspaces.plain).toMatchObject({ token: ownerToken, gatewayKey: key });
  });
});

const fixture = vi.hoisted(() => ({ endpoint: "", unavailable: false }));
vi.mock("../../backend/worker/services/analytics", async (original) => {
  const actual = await original<typeof import("../../backend/worker/services/analytics")>();
  return {
    ...actual,
    runSql: (env: Parameters<typeof actual.runSql>[0], sql: string) => {
      if (fixture.unavailable) throw new Error("Analytics unavailable");
      if (!fixture.endpoint || !sql.includes("AS successes")) return actual.runSql(env, sql);
      return {
        available: true,
        rows: [
          {
            endpoint: fixture.endpoint,
            gateway: "",
            t: "2026-12-17 00:00:00",
            path: "/inbox/send",
            method: "POST",
            requests: 10,
            successes: 7,
            errors: 2,
            timed: 8,
            duration_sum: 640,
          },
        ],
      };
    },
  };
});

it("discovery CLI reads the same metrics, assigns only ungrouped routes and respects team roles", async () => {
  const t = await teamWithRoles("cli-discovery");
  const base = `/api/teams/${t.teamId}`;
  const created = await request(`${base}/integrations`, {
    as: t.owner.as,
    method: "POST",
    json: { connectionId: null, upstreamUrl: "https://api.acme.test/test" },
  });
  expect(created.status).toBe(201);
  const id = (await readReply(created, replyShapes.created)).id;
  const owner = cli({ APIGATE_TOKEN: await newToken(t.owner.as), APIGATE_TEAM: t.teamId });
  const member = cli({ APIGATE_TOKEN: await newToken(t.member.as), APIGATE_TEAM: t.teamId });
  fixture.endpoint = id;
  try {
    expect((await member.run("discovery", "set", "--enabled=false")).code).toBe(3);
    expect(
      (
        await owner.run(
          "discovery",
          "create",
          "--integration-id",
          id,
          "--name",
          "Messaging",
          "--prefix",
          "/messages",
        )
      ).code,
    ).toBe(0);
    const before = (await member.run("discovery", "list", "--integration-id", id)).json();
    const route = before.endpoints[0].ungrouped.apis[0];
    expect(route).toMatchObject({ requests: 10, successRate: 70, errorRate: 20, avgMs: 80 });
    const assign = [
      "discovery",
      "assign",
      "--integration-id",
      id,
      "--group-id",
      "/messages",
      "--route-ids",
      JSON.stringify([route.id]),
    ];
    expect((await member.run(...assign)).code).toBe(3);
    expect((await owner.run(...assign)).code).toBe(0);
    expect((await owner.run(...assign)).code).not.toBe(0);
    expect((await owner.run("discovery", "set", "--enabled=false")).code).toBe(0);
    const after = (await member.run("discovery", "list")).json();
    expect(after).toEqual(await json(await request(`${base}/discovery`, { as: t.member.as })));
    const { enabled, review, ...groups } = after;
    expect((await member.run("discovery", "settings")).json()).toEqual({ enabled, review });
    expect(
      (await member.run("discovery", "groups", "--integration-id", id, "--limit", "1")).json(),
    ).toEqual({ ...groups, nextCursor: null });
    expect(after).toMatchObject({
      enabled: false,
      endpoints: [
        {
          groups: [
            {
              requests: 10,
              successRate: 70,
              errorRate: 20,
              avgMs: 80,
              apis: [{ source: "Manual" }],
            },
          ],
        },
      ],
    });
    fixture.unavailable = true;
    expect((await member.run("discovery", "groups")).code).toBe(1);
    expect((await member.run("discovery", "settings")).json()).toEqual({ enabled, review });
  } finally {
    fixture.endpoint = "";
    fixture.unavailable = false;
  }
});

it("manages endpoint identity and user profiles through the same permissions and HTTP contract", async () => {
  const t = await teamWithRoles("cli-identity");
  const base = `/api/teams/${t.teamId}`;
  const created = await request(`${base}/integrations`, {
    as: t.owner.as,
    method: "POST",
    json: { connectionId: null, upstreamUrl: "https://api.acme.test/test" },
  });
  const { id } = await readReply(created, replyShapes.created);
  const owner = cli({ APIGATE_TOKEN: await newToken(t.owner.as), APIGATE_TEAM: t.teamId });
  const member = cli({ APIGATE_TOKEN: await newToken(t.member.as), APIGATE_TEAM: t.teamId });
  const { key, record } = (await owner.run("keys", "create", "--name", "Test server")).json();
  const rule = JSON.stringify({
    kind: "person",
    automatic: false,
    server: { namespace: "crm", keyId: record.id, overwritesClientInput: true },
    fields: { id: { from: "header", path: "x-user-id" } },
  });
  expect((await owner.run("identity", "preview", id, "--rule", rule)).json().sample[0].value).toBe(
    "[redacted]",
  );
  const edit = ["identity", "set", id, "--rule", rule, "--revision", "0"];
  expect((await member.run(...edit)).code).toBe(3);
  expect((await owner.run(...edit)).json()).toEqual({ ok: true });
  expect((await owner.run("identity", "get", id)).json().rule).toEqual(JSON.parse(rule));
  const upstream = vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response("ok"));
  try {
    await request(`/${t.teamId}/${id}/api/router/me`, {
      as: `Bearer ${key}`,
      headers: { "x-user-id": "Test-42" },
    });
    const data = (await member.run("users", "list", "--integration-id", id)).json();
    expect(data).toEqual(await json(await request(`${base}/users`, { as: t.member.as })));
    const p = data.users[0].profileId;
    for (const section of ["profile", "totals", "trend", "activity"]) {
      const part = (
        await member.run("users", "get", p, "--section", section, "--offset", "0")
      ).json();
      expect(part).toHaveProperty(
        section === "profile" ? "user" : section === "totals" ? "requests" : section,
      );
      if (section !== "profile") expect(part).not.toHaveProperty("user");
      expect(
        (await request(`${base}/users/${p}?section=${section}`, { as: t.outsider.as })).status,
      ).toBe(404);
    }
    expect((await member.run("analytics", "show", "--section", "totals")).json()).toHaveProperty(
      "totals",
    );
    expect(
      (await member.run("analytics", "logs", "--section", "entries")).json(),
    ).not.toHaveProperty("volume");
    expect(
      (await member.run("users", "get", p, "--range", "24h", "--errors-only", "true")).json(),
    ).toMatchObject({ requests: 1, activity: [] });
    expect((await request(`${base}/users/${p}`, { as: t.outsider.as })).status).toBe(404);
    expect((await member.run("users", "delete", p)).code).toBe(3);
    expect((await owner.run("users", "retention", "--days", "1")).json()).toEqual({ ok: true });
    expect((await owner.run("users", "delete", p)).json()).toEqual({ ok: true });
  } finally {
    upstream.mockRestore();
  }
});

it("local inventory demo", async () => {
  const team = await teamWithRoles("inventory");
  const token = await newToken(team.owner.as);
  const owner = cli({}, {}, token);
  expect((await owner.run("login", "--stdin")).code).toBe(0);
  expect((await owner.run("teams", "list")).json()[0].id).toBe(team.teamId);
  expect((await owner.run("gateways", "list")).code).toBe(0);
  expect((await owner.run("integrations", "list")).json()).toEqual([]);
  const member = cli({ APIGATE_TOKEN: await newToken(team.member.as) });
  expect((await member.run("keys", "create", "--name", "Test denied")).code).toBe(3);
  expect((await request(`/api/teams/${team.teamId}/keys`, { as: team.outsider.as })).status).toBe(
    404,
  );
  const created = await owner.run(
    "integrations",
    "create",
    "--json",
    JSON.stringify({
      name: "Test inventory",
      upstreamUrl: "https://inventory.example.test/v1",
      connectionId: null,
      transform: {
        request: {
          headers: [{ action: "set", name: "x-region", value: "west", source: "custom" }],
          body: [],
        },
        response: { headers: [], body: [] },
      },
    }),
  );
  expect(created.code, created.err).toBe(0);
  const { id } = created.json();
  const { key, record } = (
    await owner.run("keys", "create", "--name", "Test reader", "--integration-id", id)
  ).json();
  expect(record.integrationId).toBe(id);
  const route = `/${team.teamId}/${id}/api/router/items/42`;
  const upstream = vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const req = new Request(input, init);
    expect(req.url).toBe("https://inventory.example.test/v1/items/42");
    expect(req.headers.get("authorization")).toBeNull();
    expect(req.headers.get("x-gateway-key")).toBeNull();
    expect(req.headers.get("x-region")).toBe("west");
    return Response.json({ stock: 7 });
  });
  try {
    expect((await request(route)).status).toBe(401);
    expect((await request(route, { as: `Bearer ${token}` })).status).toBe(401);
    const call = () => owner.run("call", id, "items/42", "--team", team.teamId, "--key", key);
    const first = await call();
    expect(first.code, first.err).toBe(0);
    expect(first.json()).toEqual({ stock: 7 });
    expect(upstream).toHaveBeenCalledTimes(1);
    console.log("GET /items/42    200 OK            upstream 1");
    expect((await owner.run("keys", "delete", record.id)).json()).toEqual({ ok: true });
    console.log("Access revoked   Test reader");
    const denied = await call();
    expect(denied.code).toBe(2);
    expect(denied.err).toContain("HTTP 401");
    expect(upstream).toHaveBeenCalledTimes(1);
    console.log("GET /items/42    401 Unauthorized  upstream 1");
  } finally {
    upstream.mockRestore();
  }
});
