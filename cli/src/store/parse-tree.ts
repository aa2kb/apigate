import { parseScalar } from "./parse-scalar.ts";
import { StoreError } from "./store-error.ts";

/** Nested names with text values, as written in the file. */
export type Tree = { [name: string]: Tree | string | null };

type Level = { childIndent?: number; indent: number; node: Tree };
type Line = { indent: number; name: string; position: number; value: string };

const ENTRY = /^("(?:[^"\\]|\\.)*"|'(?:[^']|'')*'|[^\s:#"'-][^:#]*?)\s*:(?:\s+(.*))?$/;

function readLine(text: string, position: number): Line | undefined {
  if (/^\s*(#.*)?$/.test(text)) return undefined;
  if (/^ *\t/.test(text)) throw new StoreError(`line ${position}: use spaces, not tabs, to indent`);
  const entry = text.trimStart();
  const match = ENTRY.exec(entry);
  if (!match) throw new StoreError(`line ${position}: expected "name: value"`);
  const [, name = "", value = ""] = match;
  return { indent: text.length - entry.length, name, position, value: value.trim() };
}

function parseName({ name, position }: Line): string {
  if (!name.startsWith('"') && !name.startsWith("'")) return name.trim();
  const parsed = parseScalar(name, position);
  if (parsed === null) throw new StoreError(`line ${position}: empty name`);
  return parsed;
}

/** Closes every level that the line is not inside, and returns the one it belongs to. */
function findParent(levels: Level[], top: Level, { indent, position }: Line): Level {
  while (levels.length > 0 && (levels.at(-1)?.indent ?? -1) >= indent) levels.pop();
  const parent = levels.at(-1) ?? top;
  parent.childIndent ??= indent;
  if (parent.childIndent !== indent) {
    throw new StoreError(`line ${position}: unexpected indentation`);
  }
  return parent;
}

function parseValue({ position, value }: Line): Tree | string | null {
  const isMapping = value === "" || value.startsWith("#") || /^\{\s*\}(\s+#.*)?$/.test(value);
  return isMapping ? {} : parseScalar(value, position);
}

function opensLevel({ value }: Line): boolean {
  return value === "" || value.startsWith("#");
}

/** Parses block mappings whose leaves are strings. Anything else (lists, tabs, odd indentation) is an error. */
export function parseTree(text: string): Tree {
  const top: Level = { indent: -1, node: {} };
  const levels: Level[] = [];
  for (const [index, content] of text
    .replace(/^\uFEFF/, "")
    .split(/\r?\n/)
    .entries()) {
    const line = readLine(content, index + 1);
    if (!line) continue;
    const { node } = findParent(levels, top, line);
    const name = parseName(line);
    if (Object.hasOwn(node, name)) {
      throw new StoreError(`line ${line.position}: "${name}" appears twice`);
    }
    const value = parseValue(line);
    node[name] = value;
    if (opensLevel(line) && typeof value === "object" && value !== null) {
      levels.push({ indent: line.indent, node: value });
    }
  }
  return top.node;
}
