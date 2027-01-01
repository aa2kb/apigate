/**
 * The `apigate` command line: runs one command per API operation, built from the live OpenAPI document
 * (cli/src/model.ts), so the CLI can never lag behind the API. All input and output goes through `Io`, so tests run
 * the same code against the real app (docs/cli.md).
 */
import { operations, parseValue, usage } from "./model.ts";
import type { Field, Operation, OpenApiLike } from "./model.ts";
import { LEGACY_WORKSPACE, mask, parseFolderFile, validName } from "./store.ts";
import type { Config, Store } from "./store.ts";

export type { Config, Store } from "./store.ts";

export const CLI_VERSION = "1.0.0";
export const DEFAULT_URL = "https://apigate.dev";

export type Io = {
  fetch: typeof fetch;
  env: Record<string, string | undefined>;
  out(text: string): void;
  err(text: string): void;
  /** All saved workspaces (`~/.apigate/config.yaml`, or the older single login when that file does not exist yet). */
  readConfig(): Promise<Store>;
  writeConfig(store: Store): Promise<void>;
  /** The current folder's `.apigate` file, when there is one. Only this folder is read, never its parents. */
  readFolderFile(): Promise<string | undefined>;
  readFile(path: string): Promise<Uint8Array>;
  writeFile(path: string, data: Uint8Array): Promise<void>;
  readStdin(): Promise<string>;
};

/** Exit codes: 0 done, 1 error, 2 not signed in (401), 3 not allowed (403). */
class CliError extends Error {
  readonly code: number;
  constructor(message: string, code = 1) {
    super(message);
    this.code = code;
  }
}

const GLOBAL_BOOLEANS = new Set(["help", "stdin", "version"]);
const MIME: Record<string, string> = {
  svg: "image/svg+xml",
  webp: "image/webp",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
};

type Parsed = { positionals: string[]; flags: Map<string, string | true> };

function parseRest(tokens: string[], booleans: Set<string>): Parsed {
  const positionals: string[] = [];
  const flags = new Map<string, string | true>();
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i] ?? "";
    if (!t.startsWith("--") || t === "--") {
      positionals.push(t);
      continue;
    }
    const eq = t.indexOf("=");
    if (eq > 0) {
      flags.set(t.slice(2, eq), t.slice(eq + 1));
      continue;
    }
    const name = t.slice(2);
    const next = tokens[i + 1];
    if (booleans.has(name) && (next === "true" || next === "false")) {
      flags.set(name, next);
      i++;
    } else if (booleans.has(name) || next === undefined || next.startsWith("--")) {
      flags.set(name, true);
    } else {
      flags.set(name, next);
      i++;
    }
  }
  return { positionals, flags };
}

const flagText = (flags: Map<string, string | true>, name: string): string | undefined => {
  const v = flags.get(name);
  return typeof v === "string" ? v : undefined;
};

async function readJsonArg(io: Io, value: string, what: string): Promise<unknown> {
  const text = value.startsWith("@")
    ? new TextDecoder().decode(await io.readFile(value.slice(1)))
    : value;
  try {
    return JSON.parse(text);
  } catch {
    throw new CliError(`${what} is not valid JSON`);
  }
}

function table(rows: unknown[]): string {
  const objects = rows.filter(
    (r): r is Record<string, unknown> => typeof r === "object" && r !== null,
  );
  const columns = [
    ...new Set(
      objects.flatMap((o) =>
        Object.keys(o).filter((k) => typeof o[k] !== "object" || o[k] === null),
      ),
    ),
  ];
  const cell = (v: unknown) => (v === null || v === undefined ? "" : String(v));
  const width = columns.map((c) => Math.max(c.length, ...objects.map((o) => cell(o[c]).length)));
  const line = (cells: string[]) =>
    cells
      .map((c, i) => c.padEnd(width[i] ?? 0))
      .join("  ")
      .trimEnd();
  return [line(columns), ...objects.map((o) => line(columns.map((c) => cell(o[c]))))].join("\n");
}

function show(io: Io, value: unknown, output: string | undefined) {
  if (output === "table" && Array.isArray(value)) io.out(`${table(value)}\n`);
  else io.out(`${JSON.stringify(value, null, 2)}\n`);
}

function rootHelp(ops: Operation[], version: string): string {
  const groups = new Map<string, Operation[]>();
  for (const op of ops) groups.set(op.tag, [...(groups.get(op.tag) ?? []), op]);
  const lines = [
    `apigate ${CLI_VERSION} (API ${version})`,
    "",
    "Usage: apigate <command> [arguments] [flags]",
    "",
    "Sign in:",
    "  login                 Save an API token (apigate login --token apt_…, or --stdin); --gateway-key saves a gateway key",
    "  logout                Forget the saved token",
    "  use <team>            Choose the default team (id or name)",
    "",
    "Workspaces (saved sign-ins in ~/.apigate/config.yaml):",
    "  workspaces list       Saved workspaces, secrets masked",
    "  workspaces current    The workspace, server, team and token this command would use, and where each comes from",
    "  workspaces use <name> Choose the default workspace",
    "  workspaces remove <name>  Forget a workspace on this computer",
    "",
  ];
  for (const [tag, list] of groups) {
    lines.push(`${tag}:`);
    for (const op of list) lines.push(`  ${op.command.join(" ").padEnd(24)}${op.summary}`);
    lines.push("");
  }
  lines.push(
    "Global flags:",
    "  --url <origin>        Server (APIGATE_URL, default https://apigate.dev)",
    "  --token <apt_…>       API token (APIGATE_TOKEN)",
    "  --workspace <name>    Saved workspace (APIGATE_WORKSPACE, a .apigate file in this folder, or the default)",
    "  --team <teamId>       Team for team commands (APIGATE_TEAM, or `apigate use`)",
    "  --output json|table   How lists print (default json)",
    "  --json <json|@file>   The whole request body instead of single flags",
    "  --help                Help for a command: apigate keys create --help",
    "",
    "Exit codes: 0 done, 1 error, 2 not signed in, 3 not allowed.",
  );
  return `${lines.join("\n")}\n`;
}

function commandHelp(op: Operation): string {
  const field = (f: Field) =>
    `  --${f.flag}${f.required ? " (required)" : ""}  ${f.description ?? ""}${f.choices ? ` One of: ${f.choices.join(", ")}.` : ""}`.trimEnd();
  const lines = [op.summary, "", `Usage: ${usage(op)}`, "", `API: ${op.method} ${op.path}`];
  if (op.description) lines.push("", op.description);
  if (op.positional.length > 0) {
    lines.push(
      "",
      "Arguments:",
      ...op.positional.map((f) => `  <${f.name}>  ${f.description ?? ""}`.trimEnd()),
    );
  }
  const flags = [...op.query, ...op.body];
  if (flags.length > 0) lines.push("", "Flags:", ...flags.map(field));
  if (op.auth === "token") {
    lines.push("", "Needs a signed-in identity: APIGATE_TOKEN or `apigate login`.");
  }
  if (op.auth === "gatewayKey") {
    lines.push("", "Needs a gateway key: --key or APIGATE_GATEWAY_KEY.");
  }
  return `${lines.join("\n")}\n`;
}

async function loadDocument(
  io: Io,
  base: string,
): Promise<OpenApiLike & { info?: { version?: string } }> {
  let res: Response;
  try {
    res = await io.fetch(`${base}/api/openapi.json`, { redirect: "error" });
  } catch {
    throw new CliError(`Cannot reach ${base}. Check your connection or --url.`);
  }
  if (!res.ok) {
    throw new CliError(`Cannot read the API description from ${base} (HTTP ${res.status}).`);
  }
  return (await res.json()) as OpenApiLike & { info?: { version?: string } };
}

async function apiError(res: Response): Promise<CliError> {
  const text = await res.text();
  let message = `HTTP ${res.status}`;
  try {
    const e = (
      JSON.parse(text) as { error?: { code?: string; message?: string; nextAllowedAt?: number } }
    ).error;
    if (e?.message) message = e.code ? `${e.message} (${e.code})` : e.message;
    if (res.status === 429 && e?.code === "slug_cooldown" && typeof e.nextAllowedAt === "number") {
      message += ` Next change ${new Date(e.nextAllowedAt).toISOString()} (${res.headers.get(
        "retry-after",
      )} seconds).`;
    }
  } catch {
    if (text) message = `${message}: ${text.slice(0, 200)}`;
  }
  return new CliError(message, res.status === 401 ? 2 : res.status === 403 ? 3 : 1);
}

type Context = {
  io: Io;
  base: string;
  config: Config;
  flags: Map<string, string | true>;
  save(config: Config): Promise<void>;
};

function bearer(ctx: Context, op: Operation): string | null {
  const { io, config, flags } = ctx;
  if (op.auth === "none") return null;
  if (op.auth === "gatewayKey") {
    const key = flagText(flags, "key") ?? io.env.APIGATE_GATEWAY_KEY ?? config.gatewayKey;
    if (!key) throw new CliError("No gateway key. Pass --key or set APIGATE_GATEWAY_KEY.", 2);
    return key;
  }
  const token = flagText(flags, "token") ?? io.env.APIGATE_TOKEN ?? config.token;
  if (!token) {
    throw new CliError(
      "Not signed in. Run `apigate login --token apt_…` (create a token in the console under Profile) or set APIGATE_TOKEN.",
      2,
    );
  }
  return token;
}

async function resolveTeam(ctx: Context): Promise<string> {
  const given = flagText(ctx.flags, "team") ?? ctx.io.env.APIGATE_TEAM ?? ctx.config.team;
  if (given) return given;
  const token = flagText(ctx.flags, "token") ?? ctx.io.env.APIGATE_TOKEN ?? ctx.config.token;
  if (!token) {
    throw new CliError("Not signed in. Run `apigate login --token apt_…` or set APIGATE_TOKEN.", 2);
  }
  const res = await ctx.io.fetch(`${ctx.base}/api/teams`, {
    headers: { authorization: `Bearer ${token}` },
    redirect: "error",
  });
  if (!res.ok) throw await apiError(res);
  const teams = (await res.json()) as { id: string; name: string }[];
  const [only] = teams;
  if (only && teams.length === 1) return only.id;
  throw new CliError(
    `${teams.length > 0 ? `You are in ${teams.length} teams` : "You are in no team"}: pass --team <teamId> or run \`apigate use <team>\`.${teams.map((t) => `\n  ${t.id}  ${t.name}`).join("")}`,
  );
}

async function buildBody(
  ctx: Context,
  op: Operation,
): Promise<{ body?: RequestInit["body"]; contentType?: string }> {
  const { io, flags } = ctx;
  if (op.rawBody) {
    const file = flagText(flags, "file");
    if (!file) throw new CliError("Missing --file <path>");
    const type = MIME[file.split(".").pop()?.toLowerCase() ?? ""] ?? op.rawBody;
    return { body: (await io.readFile(file)) as unknown as RequestInit["body"], contentType: type };
  }
  if (!op.jsonBody) return {};
  const whole = flagText(flags, "json");
  if (whole !== undefined) {
    return {
      body: JSON.stringify(await readJsonArg(io, whole, "--json")),
      contentType: "application/json",
    };
  }
  const body: Record<string, unknown> = {};
  for (const f of op.body) {
    const v = flags.get(f.flag);
    if (v === undefined) {
      if (f.required) throw new CliError(`Missing --${f.flag}`);
      continue;
    }
    try {
      body[f.name] = parseValue(f, v);
    } catch (error) {
      throw new CliError((error as Error).message);
    }
  }
  return { body: JSON.stringify(body), contentType: "application/json" };
}

async function runOperation(ctx: Context, op: Operation, positionals: string[]): Promise<number> {
  const { io, base, flags } = ctx;
  if (positionals.length !== op.positional.length) {
    throw new CliError(
      `Expected ${op.positional.length > 0 ? op.positional.map((f) => `<${f.name}>`).join(" ") : "no arguments"}.\nUsage: ${usage(op)}`,
    );
  }
  const token = bearer(ctx, op);
  const values: Record<string, string> = {};
  op.positional.forEach((f, i) => (values[f.name] = positionals[i] ?? ""));
  if (op.teamScoped) values.teamId = await resolveTeam(ctx);
  const path = op.path.replaceAll(/\{(\w+)\}/g, (_m, name: string) => {
    const v = values[name] ?? "";
    return name === "path" ? v.replace(/^\/+/, "") : encodeURIComponent(v);
  });
  const query = new URLSearchParams();
  for (const f of op.query) {
    const v = flags.get(f.flag);
    if (v === undefined) {
      if (f.required) throw new CliError(`Missing --${f.flag}`);
      continue;
    }
    try {
      query.set(f.name, String(parseValue(f, v)));
    } catch (error) {
      throw new CliError((error as Error).message);
    }
  }
  const router = op.auth === "gatewayKey";
  const { body, contentType } = router
    ? {
        body: flagText(flags, "data")
          ? await dataArg(io, flagText(flags, "data") as string)
          : undefined,
        contentType: undefined,
      }
    : await buildBody(ctx, op);
  const headers = new Headers();
  if (token) headers.set("authorization", `Bearer ${token}`);
  if (contentType) headers.set("content-type", contentType);
  const extra = flagText(flags, "header");
  if (router && extra) {
    const at = extra.indexOf(":");
    if (at > 0) headers.set(extra.slice(0, at).trim(), extra.slice(at + 1).trim());
  }
  const qs = query.toString();
  const method = router ? (flagText(flags, "method") ?? "GET").toUpperCase() : op.method;
  let res: Response;
  try {
    res = await io.fetch(`${base}${path}${qs ? `${path.includes("?") ? "&" : "?"}${qs}` : ""}`, {
      method,
      headers,
      body: body ?? null,
      redirect: "manual",
    });
  } catch {
    throw new CliError(`Cannot reach ${base}. Check your connection or --url.`);
  }
  if (router) {
    io.out(await res.text());
    if (!res.ok) throw new CliError(`HTTP ${res.status}`, res.status === 401 ? 2 : 1);
    return 0;
  }
  if (res.status >= 300 && res.status < 400) {
    io.out(`HTTP ${res.status} → ${res.headers.get("location") ?? ""}\n`);
    return 0;
  }
  if (!res.ok) throw await apiError(res);
  const type = res.headers.get("content-type") ?? "";
  if (!type.includes("json")) {
    const out = flagText(flags, "out");
    if (!out) throw new CliError("The response is a file: pass --out <path> to save it.");
    await io.writeFile(out, new Uint8Array(await res.arrayBuffer()));
    io.out(`Saved ${out}\n`);
    return 0;
  }
  show(io, await res.json(), flagText(flags, "output"));
  return 0;
}

async function dataArg(io: Io, value: string): Promise<string> {
  return value.startsWith("@")
    ? new TextDecoder().decode(await io.readFile(value.slice(1)))
    : value;
}

async function login(ctx: Context): Promise<number> {
  const { io, flags, base } = ctx;
  let token = flagText(flags, "token");
  if (!token && flags.get("stdin")) token = (await io.readStdin()).trim();
  const gatewayKeyOnly = flagText(flags, "gateway-key");
  if (!token && gatewayKeyOnly) {
    await ctx.save({ ...ctx.config, gatewayKey: gatewayKeyOnly, url: base });
    io.out("Saved the gateway key.\n");
    return 0;
  }
  if (!token) {
    io.out(
      `Create a token in the console (${base.replace("https://apigate.dev", "https://app.apigate.dev")}, Profile, API tokens), then run:\n  apigate login --token apt_…\nor pipe it:  echo "$TOKEN" | apigate login --stdin\n`,
    );
    return 1;
  }
  const res = await io.fetch(`${base}/api/me`, {
    headers: { authorization: `Bearer ${token}` },
    redirect: "error",
  });
  if (!res.ok) throw await apiError(res);
  const me = (await res.json()) as { user: { email: string } };
  const gatewayKey = flagText(flags, "gateway-key");
  await ctx.save({ ...ctx.config, token, url: base, ...(gatewayKey ? { gatewayKey } : {}) });
  io.out(`Signed in as ${me.user.email}\n`);
  return 0;
}

async function switchTeam(ctx: Context, name: string | undefined): Promise<number> {
  const { io, base, config, flags } = ctx;
  if (!name) {
    io.out(`${config.team ?? "No default team set."}\n`);
    return 0;
  }
  const token = flagText(flags, "token") ?? io.env.APIGATE_TOKEN ?? config.token;
  if (!token) throw new CliError("Not signed in. Run `apigate login` first.", 2);
  const res = await io.fetch(`${base}/api/teams`, {
    headers: { authorization: `Bearer ${token}` },
    redirect: "error",
  });
  if (!res.ok) throw await apiError(res);
  const teams = (await res.json()) as { id: string; name: string }[];
  const team =
    teams.find((t) => t.id === name) ??
    teams.find((t) => t.name.toLowerCase() === name.toLowerCase());
  if (!team) {
    throw new CliError(
      `No team "${name}". Your teams: ${teams.map((t) => `${t.name} (${t.id})`).join(", ") || "none"}`,
    );
  }
  await ctx.save({ ...config, team: team.id, url: base });
  io.out(`Default team: ${team.name} (${team.id})\n`);
  return 0;
}

function serverOrigin(value: string): string {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new CliError("Invalid server origin.");
  }
  const local =
    url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (
    (!local && url.protocol !== "https:") ||
    url.username ||
    url.password ||
    url.pathname !== "/" ||
    url.search ||
    url.hash
  ) {
    throw new CliError(
      "Use an HTTPS origin without credentials, a path, query or fragment. HTTP is allowed only on loopback.",
    );
  }
  return url.origin;
}

/** First words the CLI handles itself; no API command may start with one (tested). */
export const LOCAL_COMMANDS = ["login", "logout", "use", "workspaces", "version", "help"];

type Selection = { name: string; source: "flag" | "environment" | "folder" | "default" | "new" };

/** Which saved workspace a command uses: --workspace, then APIGATE_WORKSPACE, then this folder's .apigate file, then the default. */
async function selectWorkspace(
  io: Io,
  store: Store,
  flags: Map<string, string | true>,
): Promise<Selection | undefined> {
  const flag = flags.get("workspace");
  if (flag === true) throw new CliError("--workspace needs a name.");
  let chosen: Selection | undefined;
  if (flag !== undefined) chosen = { name: flag, source: "flag" };
  else if (io.env.APIGATE_WORKSPACE) {
    chosen = { name: io.env.APIGATE_WORKSPACE, source: "environment" };
  } else {
    const folder = await io.readFolderFile();
    if (folder !== undefined) {
      try {
        chosen = { name: parseFolderFile(folder), source: "folder" };
      } catch (error) {
        throw new CliError((error as Error).message);
      }
    } else if (store.defaultWorkspace) chosen = { name: store.defaultWorkspace, source: "default" };
  }
  if (chosen && !validName(chosen.name)) {
    throw new CliError(
      `"${chosen.name}" is not a valid workspace name (letters, digits, ".", "-" and "_").`,
    );
  }
  return chosen;
}

function unknownWorkspace(store: Store, name: string): CliError {
  const names = Object.keys(store.workspaces).sort();
  return new CliError(
    `No workspace "${name}". ${names.length > 0 ? `Saved workspaces: ${names.join(", ")}.` : "No workspaces are saved yet."} Save one with \`apigate login --workspace ${name} --token apt_…\`.`,
  );
}

const sameOrigin = (a: string | undefined, b: string) =>
  a !== undefined && URL.canParse(a) && new URL(a).origin === b;

/** `apigate workspaces list|current|use|remove`: local commands on the saved file. Nothing here calls the server. */
async function workspaces(
  io: Io,
  store: Store,
  args: string[],
  flags: Map<string, string | true>,
  current: { selection?: Selection | undefined; base?: string; config: Config },
): Promise<number> {
  const [action, name, ...extra] = args;
  const output = flagText(flags, "output");
  if (action === "list" && !name) {
    const rows = Object.keys(store.workspaces)
      .sort()
      .map((n) => {
        const c = store.workspaces[n] ?? {};
        return {
          name: n,
          default: n === store.defaultWorkspace,
          url: c.url ?? null,
          team: c.team ?? null,
          token: mask(c.token),
          gatewayKey: mask(c.gatewayKey),
        };
      });
    show(io, rows, output);
    return 0;
  }
  if (action === "current" && !name) {
    const { selection, base, config } = current;
    const token = flagText(flags, "token")
      ? "flag"
      : io.env.APIGATE_TOKEN
        ? "environment"
        : config.token
          ? "workspace"
          : null;
    show(
      io,
      {
        workspace: selection?.name ?? null,
        source: selection?.source ?? null,
        url: base ?? null,
        team: flagText(flags, "team") ?? io.env.APIGATE_TEAM ?? config.team ?? null,
        token:
          token === "flag"
            ? mask(flagText(flags, "token"))
            : token === "environment"
              ? mask(io.env.APIGATE_TOKEN)
              : mask(config.token),
        tokenSource: token,
      },
      output,
    );
    return 0;
  }
  if ((action === "use" || action === "remove") && name && extra.length === 0) {
    if (!store.workspaces[name]) throw unknownWorkspace(store, name);
    if (action === "use") {
      await io.writeConfig({ ...store, defaultWorkspace: name });
      io.out(`Default workspace: ${name}\n`);
    } else {
      const { [name]: _removed, ...rest } = store.workspaces;
      await io.writeConfig({
        workspaces: rest,
        ...(store.defaultWorkspace && store.defaultWorkspace !== name
          ? { defaultWorkspace: store.defaultWorkspace }
          : {}),
      });
      io.out(
        `Removed workspace ${name} from this computer. Its token still works until you delete it (apigate tokens delete).\n`,
      );
    }
    return 0;
  }
  throw new CliError("Usage: apigate workspaces list | current | use <name> | remove <name>");
}

/** Runs the CLI with `argv` (without the node and script names). Returns the exit code. */
export async function runCli(argv: string[], io: Io): Promise<number> {
  try {
    const lead: string[] = [];
    for (const word of argv) {
      if (word.startsWith("--")) break;
      lead.push(word);
    }
    const early = parseRest(argv.slice(lead.length), GLOBAL_BOOLEANS).flags;
    if (lead[0] === "version" || early.get("version")) {
      io.out(`apigate ${CLI_VERSION}\n`);
      return 0;
    }
    const store = await io.readConfig();
    const selection = await selectWorkspace(io, store, early);
    // A named workspace must exist, except when `login` saves it for the first time. Nothing is sent before this check.
    if (
      selection &&
      !store.workspaces[selection.name] &&
      lead[0] !== "login" &&
      !(lead[0] === "workspaces" && selection.source === "default")
    ) {
      throw unknownWorkspace(store, selection.name);
    }
    const name = selection?.name ?? LEGACY_WORKSPACE;
    const saved = store.workspaces[name] ?? {};
    const explicit = selection !== undefined && selection.source !== "default";
    const save = async (config: Config) => {
      const next: Store = { ...store, workspaces: { ...store.workspaces, [name]: config } };
      if (!next.defaultWorkspace) next.defaultWorkspace = name;
      await io.writeConfig(next);
    };
    if (lead[0] === "logout") {
      if (!store.workspaces[name]) {
        io.out("Signed out.\n");
        return 0;
      }
      await save({ ...saved, token: undefined });
      io.out("Signed out.\n");
      return 0;
    }
    const given = flagText(early, "url") ?? io.env.APIGATE_URL;
    const base = serverOrigin(given ?? saved.url ?? DEFAULT_URL);
    // Never carry a saved token, gateway key or team into another installation.
    const sameServer = sameOrigin(saved.url, base);
    if (explicit && saved.url && !sameServer && lead[0] !== "login") {
      throw new CliError(
        `Workspace "${name}" is saved for ${new URL(saved.url).origin}, not ${base}. Drop --url and APIGATE_URL, or choose another workspace.`,
      );
    }
    const config = sameServer ? saved : {};
    if (lead[0] === "workspaces") {
      return await workspaces(io, store, lead.slice(1), early, { selection, base, config });
    }
    if (
      lead[0] === "use" &&
      lead[1] &&
      !sameServer &&
      (saved.token || saved.gatewayKey || saved.team)
    ) {
      throw new CliError("Sign in to this server before saving a default team.", 2);
    }
    if (lead[0] === "login") return await login({ io, base, config, flags: early, save });
    if (lead[0] === "use") {
      return await switchTeam({ io, base, config, flags: early, save }, lead[1]);
    }
    // A team flag that contradicts the chosen workspace's team stops here instead of acting on the other team.
    const team = flagText(early, "team") ?? io.env.APIGATE_TEAM;
    if (explicit && team && config.team && team !== config.team) {
      throw new CliError(
        `Workspace "${name}" uses team ${config.team}, but --team or APIGATE_TEAM says ${team}. Drop one of them, or run \`apigate use <team> --workspace ${name}\`.`,
      );
    }

    const doc = await loadDocument(io, base);
    const ops = operations(doc);
    if (lead.length === 0 || lead[0] === "help") {
      const words = lead[0] === "help" ? lead.slice(1) : [];
      const target =
        words.length > 0 ? ops.find((o) => o.command.join(" ") === words.join(" ")) : undefined;
      if (words.length > 0 && !target) {
        throw new CliError(`Unknown command "${words.join(" ")}". Run \`apigate help\`.`);
      }
      io.out(target ? commandHelp(target) : rootHelp(ops, doc.info?.version ?? "?"));
      return 0;
    }
    let op: Operation | undefined;
    let used = 0;
    for (let n = lead.length; n > 0 && !op; n--) {
      op = ops.find((o) => o.command.length === n && o.command.every((w, i) => w === lead[i]));
      used = n;
    }
    if (!op) throw new CliError(`Unknown command "${lead.join(" ")}". Run \`apigate help\`.`);
    const booleans = new Set([
      ...GLOBAL_BOOLEANS,
      ...[...op.query, ...op.body].filter((f) => f.kind === "boolean").map((f) => f.flag),
    ]);
    const parsed = parseRest([...lead.slice(used), ...argv.slice(lead.length)], booleans);
    if (parsed.flags.get("help")) {
      io.out(commandHelp(op));
      return 0;
    }
    return await runOperation(
      { io, base, config, flags: parsed.flags, save },
      op,
      parsed.positionals,
    );
  } catch (error) {
    if (error instanceof CliError) {
      io.err(`error: ${error.message}\n`);
      return error.code;
    }
    io.err(`error: ${(error as Error).message}\n`);
    return 1;
  }
}
