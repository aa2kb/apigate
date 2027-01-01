import type { Operation } from "../api/operation.ts";
import { usage } from "../api/usage.ts";
import { CliError } from "../cli-error.ts";
import type { Context } from "../context.ts";
import { buildRequest } from "./build-request.ts";
import { fieldValues } from "./field-values.ts";
import { printReply } from "./print-reply.ts";
import { requestCredential } from "./request-credential.ts";
import { requestPath } from "./request-path.ts";

function checkArguments(operation: Operation, positionals: readonly string[]): void {
  if (positionals.length === operation.positional.length) return;
  const names = operation.positional.map((field) => `<${field.name}>`).join(" ");
  throw new CliError(`Expected ${names || "no arguments"}.\nUsage: ${usage(operation)}`);
}

function addQuery(path: string, values: readonly [string, unknown][]): string {
  const query = new URLSearchParams(values.map(([name, value]) => [name, String(value)]));
  if (query.size === 0) return path;
  return `${path}${path.includes("?") ? "&" : "?"}${query.toString()}`;
}

async function sendRequest(
  { base, io }: Context,
  path: string,
  init: RequestInit,
): Promise<Response> {
  try {
    return await io.fetch(`${base}${path}`, { ...init, redirect: "manual" });
  } catch (error) {
    throw new CliError(`Cannot reach ${base}. Check your connection or --url.`, { cause: error });
  }
}

/** Runs one API command: checks its arguments, sends the request and prints the reply. */
export async function runOperation(
  context: Context,
  operation: Operation,
  positionals: readonly string[],
): Promise<number> {
  checkArguments(operation, positionals);
  const credential = requestCredential(context, operation);
  const path = await requestPath(context, operation, positionals);
  const url = addQuery(path, fieldValues(operation.query, context.flags));
  const response = await sendRequest(
    context,
    url,
    await buildRequest(context, operation, credential),
  );
  const print = operation.auth === "gatewayKey" ? printReply.gateway : printReply.api;
  await print(context, response);
  return 0;
}
