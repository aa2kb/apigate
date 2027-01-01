import { CliError, EXIT_CODES } from "../cli-error.ts";
import type { Context } from "../context.ts";
import { findToken } from "../find-token.ts";
import { flagText } from "../flags.ts";
import { getWithToken } from "../get-with-token.ts";
import { teamSelection } from "../team-selection.ts";

/** The team a command works on: --team, then APIGATE_TEAM, then the saved one, then the user's only team. */
export async function resolveTeam(context: Context): Promise<string> {
  const { config, flags, io } = context;
  const given = flagText(flags, "team") ?? io.env.APIGATE_TEAM ?? config.team;
  if (given) return given;
  const token = findToken(context);
  if (!token) {
    throw new CliError("Not signed in. Run `apigate login --token apt_…` or set APIGATE_TOKEN.", {
      code: EXIT_CODES.notSignedIn,
    });
  }
  const selection = teamSelection(await getWithToken(context, "/api/teams", token));
  if (selection.kind === "missing") throw new CliError(selection.message);
  return selection.id;
}
