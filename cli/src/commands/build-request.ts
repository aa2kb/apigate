import type { Operation } from "../api/operation.ts";
import type { Context } from "../context.ts";
import { flagText } from "../flags.ts";
import { readArgument } from "./read-argument.ts";
import { requestBody } from "./request-body.ts";

type Request = { body: NonNullable<RequestInit["body"]> | null; headers: Headers; method: string };

async function gatewayRequest({ flags, io }: Context, headers: Headers): Promise<Request> {
  const data = flagText(flags, "data");
  const body = data ? await readArgument(io, data) : null;
  const header = flagText(flags, "header") ?? "";
  const colon = header.indexOf(":");
  if (colon > 0) headers.set(header.slice(0, colon).trim(), header.slice(colon + 1).trim());
  return { body, headers, method: (flagText(flags, "method") ?? "GET").toUpperCase() };
}

/** Builds the method, headers and body of a command's request. */
export async function buildRequest(
  context: Context,
  operation: Operation,
  credential: string | undefined,
): Promise<Request> {
  const headers = new Headers();
  if (credential) headers.set("authorization", `Bearer ${credential}`);
  if (operation.auth === "gatewayKey") return gatewayRequest(context, headers);
  const { body = null, contentType } = await requestBody(context, operation);
  if (contentType) headers.set("content-type", contentType);
  return { body, headers, method: operation.method };
}
