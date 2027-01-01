import { CliError } from "../cli-error.ts";
import type { Io } from "../io.ts";
import { readApiDocument } from "../read-api-document.ts";

async function fetchDocument(io: Io, base: string): Promise<Response> {
  try {
    return await io.fetch(`${base}/api/openapi.json`, { redirect: "error" });
  } catch (error) {
    throw new CliError(`Cannot reach ${base}. Check your connection or --url.`, { cause: error });
  }
}

/** Reads the API description that the commands come from. */
export async function loadDocument(
  io: Io,
  base: string,
): Promise<ReturnType<typeof readApiDocument>> {
  const response = await fetchDocument(io, base);
  if (!response.ok) {
    throw new CliError(`Cannot read the API description from ${base} (HTTP ${response.status}).`);
  }
  return readApiDocument(await response.json());
}
