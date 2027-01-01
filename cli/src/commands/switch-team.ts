import { CliError, EXIT_CODES } from "../cli-error.ts";
import type { Context } from "../context.ts";
import { findToken } from "../find-token.ts";
import { getWithToken } from "../get-with-token.ts";
import type { Config } from "../store/store.ts";
import { teamSelection } from "../team-selection.ts";

/** `apigate use [team]`: shows or saves the default team. */
export async function switchTeam(context: Context, search: string | undefined): Promise<number> {
  const { base, config, io, save } = context;
  if (!search) {
    io.out(`${config.team ?? "No default team set."}\n`);
    return 0;
  }
  const token = findToken(context);
  if (!token) {
    throw new CliError("Not signed in. Run `apigate login` first.", {
      code: EXIT_CODES.notSignedIn,
    });
  }
  const team = teamSelection(await getWithToken(context, "/api/teams", token), search);
  if (team.kind === "missing") throw new CliError(team.message);
  const next: Config = { ...config, url: base };
  if (team.id === undefined) delete next.team;
  else next.team = team.id;
  await save(next);
  io.out(`Default team: ${team.label}\n`);
  return 0;
}
