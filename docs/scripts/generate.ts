/**
 * Writes the CLI command reference (generated/docs/cli/commands/*.mdx) from the same OpenAPI document the CLI and the API
 * reference use, so the three cannot disagree (docs/cli.md). Run by `pnpm run build`; the output is gitignored.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

import { operations, sample, usage } from "../../cli/src/model.ts";
import type { Field, Operation } from "../../cli/src/model.ts";
import { readApiDocument } from "../../cli/src/read-api-document.ts";
import { prepareDocs } from "./input.ts";

const ROOT = path.resolve(import.meta.dirname, "..");
prepareDocs(ROOT, process.env.APIGATE_DOCS_DIR);
const OUT = path.join(ROOT, "generated/docs/cli/commands");
const snapshot = readFileSync(path.resolve(ROOT, "openapi/openapi.snapshot.json"), "utf8");
const doc = readApiDocument(JSON.parse(snapshot));

/** Order and wording of the command groups (the first word after `apigate`). */
const GROUPS: Readonly<Record<string, { title: string; about: string }>> = {
  integrations: {
    title: "integrations",
    about:
      "Endpoints: a destination URL, the authentication it uses, its own route, limits and logging, and request and response rules.",
  },
  connections: {
    title: "connections",
    about:
      "Authentication: reusable connections (OAuth, API key, Bearer, Basic) that several endpoints share.",
  },
  keys: { title: "keys", about: "Gateway keys (`sgw_…`) that callers send to the router." },
  teams: {
    title: "teams",
    about: "Teams: create, rename, delete and list the ones you belong to.",
  },
  members: { title: "members", about: "People in a team, their roles and invitations." },
  invitations: { title: "invitations", about: "Invitations you received." },
  gateways: {
    title: "gateways",
    about: "Create gateways, attach shared endpoints and keys, and inspect upstream relationships.",
  },
  branding: {
    title: "branding",
    about:
      "Set the workspace logo, public header and colours. Use --public-header=false to hide the header and --custom-colors=false to use stock colours.",
  },
  sharing: {
    title: "sharing",
    about:
      "Look up creators and team members who can see a list entry. This does not grant access.",
  },
  domains: { title: "domains", about: "Default addresses and custom domains for each gateway." },
  analytics: { title: "analytics", about: "Traffic and logs of a team's gateway." },
  users: {
    title: "users",
    about:
      "List and inspect team users. Admins can erase profiles and set retention. See [Users](/guides/users).",
  },
  identity: {
    title: "identity",
    about: "Preview and configure one endpoint’s identity mapping. See [Users](/guides/users).",
  },
  discovery: {
    title: "discovery",
    about:
      "Discover APIs per endpoint, review 24-hour traffic, create groups, assign routes and control daily review. Use --enabled=false to pause.",
  },
  groups: {
    title: "groups",
    about: "Path groups: fold paths that differ in an ID or a name into one API in Analytics.",
  },
  activity: { title: "activity", about: "The team's audit log." },
  tokens: {
    title: "tokens",
    about: "Your personal API tokens (`apt_…`), used by this CLI and by scripts.",
  },
  me: { title: "me", about: "Your profile and photo." },
  providers: { title: "providers", about: "Provider presets for new endpoints." },
  oauth: { title: "oauth", about: "The OAuth callback every provider redirects to." },
  call: { title: "call", about: "Send a request through a team's gateway with a gateway key." },
  health: { title: "health", about: "Is the service up." },
};

const prose = (text: string) =>
  text
    .replaceAll("{", String.raw`\{`)
    .replaceAll("}", String.raw`\}`)
    .replaceAll("<", String.raw`\<`)
    .replaceAll(">", String.raw`\>`);
const cell = (text: string) =>
  prose(text)
    .replaceAll("|", String.raw`\|`)
    .replaceAll("\n", " ");

/** Flags the router command takes that no OpenAPI field describes. */
const ROUTER_FLAGS: [string, string, boolean, string][] = [
  ["--key", "sgw_…", true, "Gateway key; also `APIGATE_GATEWAY_KEY`."],
  ["--method", "GET, POST, …", false, "HTTP method of the forwarded call (default GET)."],
  ["--data", "text or @file", false, "Request body."],
  ["--header", "Name: value", false, "One extra request header."],
];

function flagRows(op: Operation): string[] {
  const rows: string[] = [];
  const add = (name: string, type: string, required: boolean, text: string) =>
    rows.push(`| \`${name}\` | ${type} | ${required ? "yes" : "no"} | ${cell(text)} |`);
  const type = (f: Field) =>
    f.choices ? f.choices.join(String.raw` \| `) : f.kind === "json" ? "JSON" : f.kind;
  for (const f of op.positional) add(`<${f.name}>`, "argument", true, f.description ?? "");
  if (op.teamScoped) {
    add(
      "--team",
      "team id",
      false,
      "Team to act on. Defaults to `APIGATE_TEAM`, then the team chosen with `apigate use`, then your only team.",
    );
  }
  for (const f of [...op.query, ...op.body]) {
    add(`--${f.flag}`, type(f) + (f.nullable ? " or null" : ""), f.required, f.description ?? "");
  }
  if (op.path === "/api/logos/{file}") add("--out", "path", true, "Save the image here.");
  if (op.path.endsWith("/branding/logo") && op.rawBody) {
    add("--file", "path", true, "Static SVG, PNG or WebP under 512 KB.");
  } else if (op.rawBody) add("--file", "path", true, `File to send (${op.rawBody}).`);
  if (op.auth === "gatewayKey") {
    for (const [name, type, required, text] of ROUTER_FLAGS) add(name, type, required, text);
  }
  return rows;
}

function section(op: Operation): string {
  const rows = flagRows(op);
  return [
    `## apigate ${op.command.join(" ")}`,
    "",
    prose(op.summary),
    ...(op.description ? ["", prose(op.description)] : []),
    "",
    "```bash",
    op.auth === "gatewayKey"
      ? `${usage(op)} --key <sgw_…> [--method <method>] [--data <body>]`
      : usage(op),
    "```",
    ...(rows.length > 0
      ? ["", "| Option | Type | Required | What it does |", "| --- | --- | --- | --- |", ...rows]
      : []),
    "",
    "Example:",
    "",
    "```bash",
    op.auth === "gatewayKey" ? `${sample(op)} --key sgw_…` : sample(op),
    "```",
    "",
    `Runs \`${op.method} ${op.path}\`${op.auth === "none" ? " (no sign-in needed)" : op.auth === "gatewayKey" ? " with a gateway key" : ""}.`,
    "",
  ].join("\n");
}

mkdirSync(OUT, { recursive: true });

const ops = operations(doc);
const byGroup = Map.groupBy(ops, (operation) => {
  const [group] = operation.command;
  if (!group) throw new Error("Missing CLI command group");
  return group;
});
const known = Object.keys(GROUPS);
const missing = [...byGroup.keys()].filter((g) => !known.includes(g));
if (missing.length > 0) {
  throw new Error(
    `Describe these command groups in docs/scripts/generate.ts: ${missing.join(", ")}`,
  );
}

const groups = Object.entries(GROUPS).flatMap(([group, { title, about }]) => {
  const list = byGroup.get(group);
  return list ? [{ group, title, about, list }] : [];
});
for (const { group, title, about, list } of groups) {
  const front = `---\ntitle: ${title}\ndescription: ${JSON.stringify(about)}\n---\n\n`;
  writeFileSync(
    path.join(OUT, `${group}.mdx`),
    `${front}${prose(about)}\n\n${list.map(section).join("\n")}`,
  );
}

const order = groups.map(({ group }) => group);
const table = groups.map(
  ({ group, list, about }) =>
    `| [\`apigate ${group}\`](/cli/commands/${group}) | ${list.length} | ${prose(about)} |`,
);
writeFileSync(
  path.join(OUT, "index.mdx"),
  `---\ntitle: Commands\ndescription: Every apigate command, its options and an example.\n---\n\nThe CLI has one command for every operation of the API (${ops.length} in total), plus \`login\`, \`logout\`, \`use\`, \`help\` and \`version\` (see [Sign in](/cli/authentication)). Run \`apigate help\` to list them and \`apigate help <command>\` for one.\n\n| Group | Commands | What it covers |\n| --- | --- | --- |\n${table.join("\n")}\n`,
);
writeFileSync(
  path.join(OUT, "meta.json"),
  JSON.stringify({ title: "Commands", pages: ["index", ...order] }, null, 2),
);
console.log(`CLI reference: ${ops.length} commands in ${order.length} groups`);
