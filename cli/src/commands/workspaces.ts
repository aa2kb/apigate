import { CliError } from "../cli-error.ts";
import type { Connection } from "../connect-server.ts";
import { flagText } from "../flags.ts";
import { printValue } from "../print-value.ts";
import type { Session } from "../session.ts";
import { changeWorkspaces } from "./change-workspaces.ts";
import { currentWorkspace } from "./current-workspace.ts";
import { listWorkspaces } from "./list-workspaces.ts";

/** `apigate workspaces list|current|use|remove`: local commands on the saved file. Nothing here calls the server. */
export async function workspaces(session: Session, connection: Connection): Promise<number> {
  const [, action, name, ...extra] = session.words;
  const format = flagText(session.flags, "output");
  if (action === "list" && !name) {
    printValue(session.io, listWorkspaces(session.store), format);
    return 0;
  }
  if (action === "current" && !name) {
    printValue(session.io, currentWorkspace(session, connection), format);
    return 0;
  }
  if ((action === "use" || action === "remove") && name && extra.length === 0) {
    await changeWorkspaces(session, action, name);
    return 0;
  }
  throw new CliError("Usage: apigate workspaces list | current | use <name> | remove <name>");
}
