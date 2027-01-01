import type { Io } from "../io.ts";

/** The text of a flag's value, or of the file it names with `@`. */
export async function readArgument(io: Io, value: string): Promise<string> {
  if (!value.startsWith("@")) return value;
  return new TextDecoder().decode(await io.readFile(value.slice(1)));
}
