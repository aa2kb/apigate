/**
 * The `apigate` command line: runs one command per API operation, built from the live OpenAPI document
 * (cli/src/api/operations.ts), so the CLI can never lag behind the API. All input and output goes through `Io`, so
 * tests run the same code against the real app.
 */
import { CliError, EXIT_CODES } from "./cli-error.ts";
import { CLI_VERSION } from "./cli-version.ts";
import { login } from "./commands/login.ts";
import { logout } from "./commands/logout.ts";
import { runApiCommand } from "./commands/run-api-command.ts";
import { switchTeam } from "./commands/switch-team.ts";
import { workspaces } from "./commands/workspaces.ts";
import { connectServer } from "./connect-server.ts";
import type { Connection } from "./connect-server.ts";
import { flagText } from "./flags.ts";
import { hasFlag } from "./has-flag.ts";
import type { Io } from "./io.ts";
import { parseArguments } from "./parse-arguments.ts";
import { openSession } from "./session.ts";
import type { CommandLine, Session } from "./session.ts";

const DEFAULT_URL = "https://apigate.dev";
const GLOBAL_SWITCHES: ReadonlySet<string> = new Set(["help", "stdin", "version"]);

/** First words the CLI handles itself; no API command may start with one (tested). */
export const LOCAL_COMMANDS = ["login", "logout", "use", "workspaces", "version", "help"];

function readCommandLine(argv: readonly string[]): CommandLine {
  const firstFlag = argv.findIndex((word) => word.startsWith("--"));
  const words = firstFlag === -1 ? argv : argv.slice(0, firstFlag);
  const { flags } = parseArguments(argv.slice(words.length), GLOBAL_SWITCHES);
  return { argv, flags, words };
}

/** A default team belongs to a sign-in, so it is not saved next to a sign-in for another server. */
function checkTeamServer({ saved }: Session, { isSavedServer }: Connection): void {
  if (isSavedServer) return;
  if (saved.token || saved.gatewayKey || saved.team) {
    throw new CliError("Sign in to this server before saving a default team.", {
      code: EXIT_CODES.notSignedIn,
    });
  }
}

/** A team flag that contradicts the chosen workspace's team stops here instead of acting on the other team. */
function checkTeamFlag({ flags, io, isExplicit, name }: Session, { config }: Connection): void {
  const team = flagText(flags, "team") ?? io.env.APIGATE_TEAM;
  if (isExplicit && team && config.team && team !== config.team) {
    throw new CliError(
      `Workspace "${name}" uses team ${config.team}, but --team or APIGATE_TEAM says ${team}. Drop one of them, or run \`apigate use <team> --workspace ${name}\`.`,
    );
  }
}

async function runCommand(session: Session): Promise<number> {
  const [command, team] = session.words;
  if (command === "logout") return logout(session);
  const connection = connectServer(session, DEFAULT_URL);
  if (command === "workspaces") return workspaces(session, connection);
  const { base, config } = connection;
  const { flags, io, save } = session;
  const context = { base, config, flags, io, save };
  if (command === "login") return login(context);
  if (command === "use") {
    if (team) checkTeamServer(session, connection);
    return switchTeam(context, team);
  }
  checkTeamFlag(session, connection);
  return runApiCommand(context, session, GLOBAL_SWITCHES);
}

function reportFailure(io: Io, error: unknown): number {
  const message =
    typeof error === "object" &&
    error !== null &&
    "message" in error &&
    typeof error.message === "string"
      ? error.message
      : undefined;
  io.err(`error: ${message}\n`);
  return error instanceof CliError ? error.code : EXIT_CODES.failed;
}

/** Runs the CLI with `argv` (without the node and script names). Returns the exit code. */
export async function runCli(argv: readonly string[], io: Io): Promise<number> {
  try {
    const line = readCommandLine(argv);
    if (line.words[0] === "version" || hasFlag(line.flags, "version")) {
      io.out(`apigate ${CLI_VERSION}\n`);
      return EXIT_CODES.done;
    }
    const session = await openSession(line, io);
    return await runCommand(session);
  } catch (error) {
    return reportFailure(io, error);
  }
}
