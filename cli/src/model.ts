/**
 * The CLI's view of the API: turns an OpenAPI document into one command description per operation.
 * Pure code with no Node or Worker imports, used by the docs (x-codeSamples, /docs/cli) and by the CLI itself,
 * so the commands, the samples and the reference can never disagree (docs/cli.md).
 */

export type Schema = {
  type?: string | string[];
  properties?: Record<string, Schema>;
  required?: string[];
  enum?: unknown[];
  anyOf?: Schema[];
  oneOf?: Schema[];
  $ref?: string;
  description?: string;
  example?: unknown;
  default?: unknown;
  nullable?: boolean;
  format?: string;
};
export type OperationObject = {
  tags?: string[];
  summary?: string;
  description?: string;
  security?: Record<string, string[]>[];
  parameters?: {
    name: string;
    in: string;
    required?: boolean;
    description?: string;
    schema?: Schema;
  }[];
  requestBody?: { required?: boolean; content: Record<string, { schema?: Schema }> };
  "x-cli"?: false | { command?: string };
};
export type OpenApiLike = {
  paths?: Record<string, Record<string, OperationObject | undefined> | undefined>;
  components?: { schemas?: Record<string, Schema> };
};

export type FieldKind = "string" | "number" | "boolean" | "json";
export type Field = {
  name: string;
  flag: string;
  kind: FieldKind;
  required: boolean;
  nullable: boolean;
  description?: string | undefined;
  example?: unknown;
  choices?: string[] | undefined;
};
export type Operation = {
  command: string[];
  method: string;
  path: string;
  summary: string;
  description: string;
  tag: string;
  auth: "none" | "token" | "gatewayKey";
  /** The path has {teamId}: given as --team. */
  teamScoped: boolean;
  teamExample: string;
  /** Other path parameters, in path order: positional arguments. */
  positional: Field[];
  query: Field[];
  /** Fields of a JSON body (flags). */
  body: Field[];
  jsonBody: boolean;
  /** Content type of a raw (file) body, sent from --file. */
  rawBody: string | null;
};

const METHODS = ["get", "post", "put", "patch", "delete"] as const;

export const kebab = (name: string) =>
  name
    .replaceAll(/([a-z0-9])([A-Z])/g, "$1-$2")
    .replaceAll("_", "-")
    .toLowerCase();

function resolve(doc: OpenApiLike, schema: Schema | undefined): Schema {
  let s = schema ?? {};
  for (let i = 0; i < 8 && s.$ref; i++) {
    s = doc.components?.schemas?.[s.$ref.split("/").pop() ?? ""] ?? {};
  }
  return s;
}

/** Type names of a schema, with null split out ("string | null", anyOf, nullable). */
function typesOf(
  doc: OpenApiLike,
  schema: Schema | undefined,
): { types: string[]; nullable: boolean; base: Schema } {
  const s = resolve(doc, schema);
  const alternatives = s.anyOf ?? s.oneOf;
  if (alternatives) {
    const parts = alternatives.map((a) => typesOf(doc, a));
    const base = parts.find((p) => !(p.types.length === 1 && p.types[0] === "null"))?.base ?? s;
    return {
      types: parts.flatMap((p) => p.types).filter((t) => t !== "null"),
      nullable: parts.some((p) => p.nullable || p.types.includes("null")),
      base,
    };
  }
  const list = Array.isArray(s.type) ? s.type : s.type ? [s.type] : [];
  return {
    types: list.filter((t) => t !== "null"),
    nullable: list.includes("null") || s.nullable === true,
    base: s,
  };
}

function field(
  doc: OpenApiLike,
  name: string,
  schema: Schema | undefined,
  required: boolean,
  description?: string,
): Field {
  const { types, nullable, base } = typesOf(doc, schema);
  const kind: FieldKind =
    types.length === 1
      ? types[0] === "boolean"
        ? "boolean"
        : types[0] === "integer" || types[0] === "number"
          ? "number"
          : types[0] === "string"
            ? "string"
            : "json"
      : "json";
  const choices = base.enum?.filter((v): v is string => typeof v === "string");
  return {
    name,
    flag: kebab(name),
    kind,
    required,
    nullable,
    description: description ?? base.description,
    example: base.example,
    ...(choices?.length ? { choices } : {}),
  };
}

export function operations(doc: OpenApiLike): Operation[] {
  const found: Operation[] = [];
  for (const [path, item] of Object.entries(doc.paths ?? {})) {
    for (const method of METHODS) {
      const op = item?.[method];
      const cli = op?.["x-cli"];
      if (!op || typeof cli !== "object" || !cli.command) continue;
      const params = op.parameters ?? [];
      const pathParams = [...path.matchAll(/\{(\w+)\}/g)].map(([, name = ""]) => name);
      const byName = (n: string) => params.find((p) => p.in === "path" && p.name === n);
      const teamParam = byName("teamId");
      const content = op.requestBody?.content ?? {};
      const jsonSchema = content["application/json"]?.schema;
      const rawType = Object.keys(content).find((t) => t !== "application/json") ?? null;
      const bodyObject = jsonSchema ? resolve(doc, jsonSchema) : null;
      const required = new Set(bodyObject?.required ?? []);
      const security = (op.security ?? []).flatMap((s) => Object.keys(s));
      found.push({
        command: cli.command.split(" "),
        method: method.toUpperCase(),
        path,
        summary: op.summary ?? "",
        description: op.description ?? "",
        tag: op.tags?.[0] ?? "",
        auth: security.includes("gatewayKey")
          ? "gatewayKey"
          : security.length > 0
            ? "token"
            : "none",
        teamScoped: pathParams.includes("teamId"),
        teamExample: String(teamParam?.schema?.example ?? "tm_8f2k3j9d0s1a7q4w"),
        positional: pathParams
          .filter((n) => n !== "teamId")
          .map((n) => field(doc, n, byName(n)?.schema, true, byName(n)?.description)),
        query: params
          .filter((p) => p.in === "query")
          .map((p) => field(doc, p.name, p.schema, p.required === true, p.description)),
        body: Object.entries(bodyObject?.properties ?? {}).map(([n, s]) =>
          field(doc, n, s, required.has(n)),
        ),
        jsonBody: Boolean(jsonSchema),
        rawBody: rawType,
      });
    }
  }
  return found;
}

const quote = (v: string) =>
  /^[\w@%+=:,./-]+$/.test(v) ? v : `'${v.replaceAll("'", String.raw`'\''`)}'`;
const placeholder = (f: Field) =>
  `<${f.choices ? f.choices.join("|") : f.kind === "json" ? "json" : f.name}>`;
const sampleValue = (f: Field) =>
  f.example !== undefined && f.kind !== "json" ? quote(String(f.example)) : placeholder(f);

/** One line of syntax: `apigate keys create --team <teamId> --name <name> [--expires-at <number>]`. */
export function usage(op: Operation): string {
  const parts = ["apigate", ...op.command];
  for (const f of op.positional) parts.push(`<${f.name}>`);
  if (op.teamScoped) parts.push("[--team <teamId>]");
  for (const f of op.query) {
    parts.push(f.required ? `--${f.flag} ${placeholder(f)}` : `[--${f.flag} ${placeholder(f)}]`);
  }
  for (const f of op.body) {
    parts.push(
      f.kind === "boolean"
        ? `${f.required ? "" : "["}--${f.flag}${f.required ? "" : "]"}`
        : f.required
          ? `--${f.flag} ${placeholder(f)}`
          : `[--${f.flag} ${placeholder(f)}]`,
    );
  }
  if (op.rawBody) parts.push("--file <path>");
  if (op.path === "/api/logos/{file}") parts.push("--out <path>");
  return parts.join(" ");
}

/** The example for the API reference (OpenAPI x-codeSamples): required flags only, example values where the schema has them. */
export function sample(op: Operation): string {
  const parts = ["apigate", ...op.command];
  for (const f of op.positional) parts.push(sampleValue(f));
  if (op.teamScoped) parts.push("--team", op.teamExample);
  for (const f of [...op.query, ...op.body].filter((f) => f.required)) {
    parts.push(f.kind === "boolean" ? `--${f.flag}` : `--${f.flag} ${sampleValue(f)}`);
  }
  if (op.rawBody) parts.push("--file", "./photo.webp");
  if (op.path === "/api/logos/{file}") parts.push("--out", "./logo.png");
  return parts.join(" ");
}

/** Converts a flag's text to the JSON value of its field. Throws a short message on bad input. */
export function parseValue(f: Field, text: string | true): unknown {
  if (f.nullable && text === "null") return null;
  if (f.kind === "boolean") {
    if (text === true || text === "true") return true;
    if (text === "false") return false;
    throw new Error(`--${f.flag} must be true or false`);
  }
  if (text === true) throw new Error(`--${f.flag} needs a value`);
  if (f.kind === "number") {
    const n = Number(text);
    if (text.trim() === "" || !Number.isFinite(n)) throw new Error(`--${f.flag} must be a number`);
    return n;
  }
  if (f.kind === "json") {
    try {
      return JSON.parse(text);
    } catch {
      throw new Error(`--${f.flag} must be valid JSON`);
    }
  }
  if (f.choices && !f.choices.includes(text)) {
    throw new Error(`--${f.flag} must be one of: ${f.choices.join(", ")}`);
  }
  return text;
}
