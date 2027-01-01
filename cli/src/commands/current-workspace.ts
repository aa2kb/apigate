import type { Connection } from "../connect-server.ts";
import { flagText } from "../flags.ts";
import type { Session } from "../session.ts";
import { maskSecret } from "../store/mask-secret.ts";

type CurrentWorkspace = {
  readonly source: string | null;
  readonly team: string | null;
  readonly token: string | null;
  readonly tokenSource: string | null;
  readonly url: string;
  readonly workspace: string | null;
};

function currentToken(
  { flags, io }: Session,
  { config }: Connection,
): Pick<CurrentWorkspace, "token" | "tokenSource"> {
  const tokens = [
    { source: "flag", token: flagText(flags, "token") },
    { source: "environment", token: io.env.APIGATE_TOKEN },
    { source: "workspace", token: config.token },
  ];
  const used = tokens.find(({ token }) => token);
  return { token: maskSecret(used?.token), tokenSource: used?.source ?? null };
}

/** What a command would use right now, and where each value comes from. */
export function currentWorkspace(session: Session, connection: Connection): CurrentWorkspace {
  const { flags, io, selection } = session;
  const { base, config } = connection;
  return {
    workspace: selection?.name ?? null,
    source: selection?.source ?? null,
    url: base,
    team: flagText(flags, "team") ?? io.env.APIGATE_TEAM ?? config.team ?? null,
    ...currentToken(session, connection),
  };
}
