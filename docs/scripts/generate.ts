/**
 * Writes the CLI command reference (generated/docs/cli/commands/*.mdx) from the same OpenAPI document the CLI and the API
 * reference use, so the three cannot disagree (docs/cli.md). Run by `pnpm run build`; the output is gitignored.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

import type { Field, Operation } from "../../cli/src/api/operation.ts";
import { operations } from "../../cli/src/api/operations.ts";
import { sample } from "../../cli/src/api/sample.ts";
import { usage } from "../../cli/src/api/usage.ts";
import { readApiDocument } from "../../cli/src/read-api-document.ts";
import { GROUPS } from "./command-groups.ts";
import { prepareDocs } from "./input.ts";

const ROOT = path.resolve(import.meta.dirname, "..");
prepareDocs(ROOT, process.env.APIGATE_DOCS_DIR);
const OUT = path.join(ROOT, "generated/docs/cli/commands");
const snapshot = readFileSync(path.resolve(ROOT, "openapi/openapi.snapshot.json"), "utf8");
const doc = readApiDocument(JSON.parse(snapshot));

const prose = (text: string): string =>
  text
    .replaceAll("{", String.raw`\{`)
    .replaceAll("}", String.raw`\}`)
    .replaceAll("<", String.raw`\<`)
    .replaceAll(">", String.raw`\>`);
const cell = (text: string): string =>
  prose(text)
    .replaceAll("|", String.raw`\|`)
    .replaceAll("\n", " ");

type Flag = readonly [name: string, kind: string, required: boolean, description: string];

/** Flags the router command takes that no OpenAPI field describes. */
const ROUTER_FLAGS: readonly Flag[] = [
  ["--key", "sgw_…", true, "Gateway key; also `APIGATE_GATEWAY_KEY`."],
  ["--method", "GET, POST, …", false, "HTTP method of the forwarded call (default GET)."],
  ["--data", "text or @file", false, "Request body."],
  ["--header", "Name: value", false, "One extra request header."],
];

function flagRow([name, kind, required, description]: Flag): string {
  return `| \`${name}\` | ${kind} | ${required ? "yes" : "no"} | ${cell(description)} |`;
}

function fieldType(field: Field): string {
  if (field.choices) return field.choices.join(String.raw` \| `);
  return field.kind === "json" ? "JSON" : field.kind;
}

function flagRows(operation: Operation): string[] {
  const flags: Flag[] = operation.positional.map((field): Flag => [
    `<${field.name}>`,
    "argument",
    true,
    field.description ?? "",
  ]);
  if (operation.teamScoped) {
    flags.push([
      "--team",
      "team id",
      false,
      "Team to act on. Defaults to `APIGATE_TEAM`, then the team chosen with `apigate use`, then your only team.",
    ]);
  }
  for (const field of [...operation.query, ...operation.body]) {
    const kind = fieldType(field) + (field.nullable ? " or null" : "");
    flags.push([`--${field.flag}`, kind, field.required, field.description ?? ""]);
  }
  if (operation.path === "/api/logos/{file}") {
    flags.push(["--out", "path", true, "Save the image here."]);
  }
  if (operation.rawBody) {
    const description = operation.path.endsWith("/branding/logo")
      ? "Static SVG, PNG or WebP under 512 KB."
      : `File to send (${operation.rawBody}).`;
    flags.push(["--file", "path", true, description]);
  }
  if (operation.auth === "gatewayKey") flags.push(...ROUTER_FLAGS);
  return flags.map((flag) => flagRow(flag));
}

function signInNote(auth: Operation["auth"]): string {
  if (auth === "none") return " (no sign-in needed)";
  return auth === "gatewayKey" ? " with a gateway key" : "";
}

function section(operation: Operation): string {
  const rows = flagRows(operation);
  return [
    `## apigate ${operation.command.join(" ")}`,
    "",
    prose(operation.summary),
    ...(operation.description ? ["", prose(operation.description)] : []),
    "",
    "```bash",
    operation.auth === "gatewayKey"
      ? `${usage(operation)} --key <sgw_…> [--method <method>] [--data <body>]`
      : usage(operation),
    "```",
    ...(rows.length > 0
      ? ["", "| Option | Type | Required | What it does |", "| --- | --- | --- | --- |", ...rows]
      : []),
    "",
    "Example:",
    "",
    "```bash",
    operation.auth === "gatewayKey" ? `${sample(operation)} --key sgw_…` : sample(operation),
    "```",
    "",
    `Runs \`${operation.method} ${operation.path}\`${signInNote(operation.auth)}.`,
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
const missing = [...byGroup.keys()].filter((group) => !known.includes(group));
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
    `${front}${prose(about)}\n\n${list.map((operation) => section(operation)).join("\n")}`,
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
