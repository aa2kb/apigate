import { CliError } from "./cli-error.ts";
import { flagText } from "./flags.ts";
import { serverOrigin } from "./server-origin.ts";
import type { Session } from "./session.ts";
import type { Config } from "./store/store.ts";

/** The server a command talks to, and the saved sign-in it may use there. */
export type Connection = {
  readonly base: string;
  readonly config: Config;
  readonly isSavedServer: boolean;
};

function savedOrigin({ url }: Config): string | undefined {
  return url !== undefined && URL.canParse(url) ? new URL(url).origin : undefined;
}

/** Chooses the server: --url, then APIGATE_URL, then the saved one. Refuses a server the named workspace is not for. */
export function connectServer(session: Session, defaultUrl: string): Connection {
  const { flags, io, isExplicit, name, saved, words } = session;
  const given = flagText(flags, "url") ?? io.env.APIGATE_URL;
  const base = serverOrigin(given ?? saved.url ?? defaultUrl);
  const origin = savedOrigin(saved);
  const isSavedServer = origin === base;
  if (isExplicit && saved.url && !isSavedServer && words[0] !== "login") {
    throw new CliError(
      `Workspace "${name}" is saved for ${origin}, not ${base}. Drop --url and APIGATE_URL, or choose another workspace.`,
    );
  }
  // Never carry a saved token, gateway key or team into another installation.
  return { base, config: isSavedServer ? saved : {}, isSavedServer };
}
