import { CliError, EXIT_CODES } from "../cli-error.ts";
import type { Context } from "../context.ts";
import { flagText } from "../flags.ts";
import { printValue } from "../print-value.ts";
import { replyError } from "../reply-error.ts";

const FIRST_REDIRECT = 300;

function isRedirect({ status }: Response): boolean {
  return status >= FIRST_REDIRECT && status < 400;
}

async function saveFile({ flags, io }: Context, response: Response): Promise<void> {
  const file = flagText(flags, "out");
  if (!file) throw new CliError("The response is a file: pass --out <path> to save it.");
  await io.writeFile(file, new Uint8Array(await response.arrayBuffer()));
  io.out(`Saved ${file}\n`);
}

/** Prints what the gateway returned as it is, and fails on an error status. */
async function printGatewayReply({ io }: Context, response: Response): Promise<void> {
  io.out(await response.text());
  if (response.ok) return;
  const code = response.status === 401 ? EXIT_CODES.notSignedIn : EXIT_CODES.failed;
  throw new CliError(`HTTP ${response.status}`, { code });
}

/** Prints the reply of an API command: JSON, a redirect address or a saved file. */
async function printApiReply(context: Context, response: Response): Promise<void> {
  const { flags, io } = context;
  if (isRedirect(response)) {
    io.out(`HTTP ${response.status} → ${response.headers.get("location") ?? ""}\n`);
    return;
  }
  if (!response.ok) throw await replyError(response);
  if (response.headers.get("content-type")?.includes("json")) {
    printValue(io, await response.json(), flagText(flags, "output"));
  } else {
    await saveFile(context, response);
  }
}

/** How a reply is printed depends on whether it comes from our API or through the gateway. */
export const printReply = { api: printApiReply, gateway: printGatewayReply };
