import type { OpenApiLike } from "./api/open-api.ts";
import { replyField } from "./reply-field.ts";
import { replyText } from "./reply-text.ts";

type Document = OpenApiLike & { info?: { version?: string } };
type Check = (value: unknown) => boolean;

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function text(value: unknown): boolean {
  return typeof value === "string";
}

function flag(value: unknown): boolean {
  return typeof value === "boolean";
}

function arrayOf(check: Check): Check {
  return (value) => Array.isArray(value) && value.every((item: unknown) => check(item));
}

function dictionary(check: Check): Check {
  return (value) => record(value) && Object.values(value).every((item) => check(item));
}

function optionalFields(fields: Record<string, Check>): Check {
  const entries = Object.entries(fields);
  return (value) =>
    record(value) && entries.every(([key, check]) => value[key] === undefined || check(value[key]));
}

function schema(value: unknown): boolean {
  return checkSchema(value);
}

const checkSchema = optionalFields({
  type: (kind) => text(kind) || arrayOf(text)(kind),
  properties: dictionary(schema),
  required: arrayOf(text),
  enum: Array.isArray,
  anyOf: arrayOf(schema),
  oneOf: arrayOf(schema),
  $ref: text,
  description: text,
  nullable: flag,
  format: text,
});

const parameterFields = optionalFields({ required: flag, description: text, schema });
function parameter(value: unknown): boolean {
  return record(value) && text(value.name) && text(value.in) && parameterFields(value);
}

const content = dictionary(optionalFields({ schema }));
const bodyFields = optionalFields({ required: flag });
function requestBody(value: unknown): boolean {
  return record(value) && content(value.content) && bodyFields(value);
}

function commandInfo(value: unknown): boolean {
  if (value === false) return true;
  if (!record(value)) return false;
  if (value.command === undefined || text(value.command)) return true;
  const enabled = Boolean(value.command);
  if (!enabled) return false;
  throw new TypeError("command.split is not a function");
}

const operation = optionalFields({
  "x-cli": commandInfo,
  tags: arrayOf(text),
  summary: text,
  description: text,
  security: arrayOf(dictionary(arrayOf(text))),
  parameters: arrayOf(parameter),
  requestBody,
});

const checkDocument = optionalFields({
  info: optionalFields({ version: text }),
  paths: dictionary(dictionary(operation)),
  components: optionalFields({ schemas: dictionary(schema) }),
});

function apiDocument(value: unknown): value is Document {
  return checkDocument(value);
}

// Path-level metadata is not an operation. Keep the original operation objects for CLI annotations.
function operationPaths(paths: unknown): Record<string, unknown> {
  if (!record(paths)) return {};
  const metadata = new Set(["$ref", "summary", "description", "servers", "parameters"]);
  const result: [string, unknown][] = [];
  for (const [path, item] of Object.entries(paths)) {
    if (!record(item) || path.startsWith("x-")) continue;
    const methods = Object.entries(item).filter(
      ([key]) => !key.startsWith("x-") && !metadata.has(key),
    );
    result.push([path, Object.fromEntries(methods)]);
  }
  return Object.fromEntries(result);
}

/** Check the CLI portion of the server document without losing operation extensions or following references. */
export function readApiDocument(value: unknown): Document {
  const paths = replyField(value, "paths");
  if (!record(value)) return {};
  const info = record(value.info) ? value.info : {};
  const version = replyText(info.version, "?");
  const document = { ...value, paths: operationPaths(paths), info: { ...info, version } };
  if (!apiDocument(document)) throw new TypeError("Invalid API description");
  return document;
}
