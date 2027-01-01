import type { Context } from "./context.ts";
import { flagText } from "./flags.ts";

/** The API token of a command: --token, then APIGATE_TOKEN, then the saved one. */
export function findToken({ config, flags, io }: Context): string | undefined {
  return flagText(flags, "token") ?? io.env.APIGATE_TOKEN ?? config.token;
}
