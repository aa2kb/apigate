import { StoreError } from "./store-error.ts";

type Quoted = { rest: string; value: string };

function unreadableValue(line: number): StoreError {
  return new StoreError(`line ${line}: unreadable value`);
}

function parseDoubleQuoted(text: string, line: number): string {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw unreadableValue(line);
  }
  if (typeof value !== "string") throw unreadableValue(line);
  return value;
}

function parseQuoted(text: string, line: number): Quoted {
  const isDouble = text.startsWith('"');
  const match = (isDouble ? /^"(?:[^"\\]|\\.)*"/ : /^'(?:[^']|'')*'/).exec(text);
  if (!match) throw unreadableValue(line);
  const [quoted] = match;
  return {
    rest: text.slice(quoted.length),
    value: isDouble ? parseDoubleQuoted(quoted, line) : quoted.slice(1, -1).replaceAll("''", "'"),
  };
}

function parsePlain(text: string, line: number): string | null {
  const comment = text.search(/\s#/);
  const plain = (comment === -1 ? text : text.slice(0, comment)).trim();
  if (plain === "" || plain === "~" || plain === "null") return null;
  if (/^[[{&*!|>%@`]/.test(plain)) throw unreadableValue(line);
  return plain;
}

/** Reads one value: quoted or plain text, or null for an empty one. A comment may follow it. */
export function parseScalar(text: string, line: number): string | null {
  if (!text.startsWith('"') && !text.startsWith("'")) return parsePlain(text, line);
  const { rest, value } = parseQuoted(text, line);
  if (rest.trim() !== "" && !/^\s+#/.test(rest)) throw unreadableValue(line);
  return value;
}
