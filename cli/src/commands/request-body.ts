import type { Operation } from "../api/operation.ts";
import { CliError } from "../cli-error.ts";
import type { Context } from "../context.ts";
import { flagText } from "../flags.ts";
import { fieldValues } from "./field-values.ts";
import { readArgument } from "./read-argument.ts";

/** What a request sends. */
export type RequestBody = { body?: NonNullable<RequestInit["body"]>; contentType?: string };

const IMAGE_TYPES: Readonly<Record<string, string>> = {
  svg: "image/svg+xml",
  webp: "image/webp",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
};

async function fileBody({ flags, io }: Context, standardType: string): Promise<RequestBody> {
  const file = flagText(flags, "file");
  if (!file) throw new CliError("Missing --file <path>");
  const extension = file.split(".").pop()?.toLowerCase() ?? "";
  const bytes = await io.readFile(file);
  const body =
    bytes.buffer instanceof ArrayBuffer
      ? new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength)
      : new Uint8Array(bytes);
  return { body, contentType: IMAGE_TYPES[extension] ?? standardType };
}

async function wholeBody({ io }: Context, argument: string): Promise<unknown> {
  const text = await readArgument(io, argument);
  try {
    return JSON.parse(text);
  } catch (error) {
    throw new CliError("--json is not valid JSON", { cause: error });
  }
}

/** Builds the body of an API request from --file, --json or the single flags. */
export async function requestBody(context: Context, operation: Operation): Promise<RequestBody> {
  if (operation.rawBody) return fileBody(context, operation.rawBody);
  if (!operation.jsonBody) return {};
  const whole = flagText(context.flags, "json");
  const value =
    whole === undefined
      ? Object.fromEntries(fieldValues(operation.body, context.flags))
      : await wholeBody(context, whole);
  return { body: JSON.stringify(value), contentType: "application/json" };
}
