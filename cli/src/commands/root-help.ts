import type { Operation } from "../api/operation.ts";
import { CLI_VERSION } from "../cli-version.ts";

const COMMAND_WIDTH = 24;

const LOCAL_HELP = `Usage: apigate <command> [arguments] [flags]

Sign in:
  login                 Save an API token (apigate login --token apt_…, or --stdin); --gateway-key saves a gateway key
  logout                Forget the saved token
  use <team>            Choose the default team (id or name)

Workspaces (saved sign-ins in ~/.apigate/config.yaml):
  workspaces list       Saved workspaces, secrets masked
  workspaces current    The workspace, server, team and token this command would use, and where each comes from
  workspaces use <name> Choose the default workspace
  workspaces remove <name>  Forget a workspace on this computer
`;

const FLAG_HELP = `Global flags:
  --url <origin>        Server (APIGATE_URL, default https://apigate.dev)
  --token <apt_…>       API token (APIGATE_TOKEN)
  --workspace <name>    Saved workspace (APIGATE_WORKSPACE, a .apigate file in this folder, or the default)
  --team <teamId>       Team for team commands (APIGATE_TEAM, or \`apigate use\`)
  --output json|table   How lists print (default json)
  --json <json|@file>   The whole request body instead of single flags
  --help                Help for a command: apigate keys create --help

Exit codes: 0 done, 1 error, 2 not signed in, 3 not allowed.
`;

function groupHelp(tag: string, operations: readonly Operation[]): string {
  const lines = operations.map(
    ({ command, summary }) => `  ${command.join(" ").padEnd(COMMAND_WIDTH)}${summary}\n`,
  );
  return `${tag}:\n${lines.join("")}`;
}

/** The overview: local commands, every API command by group, and the global flags. */
export function rootHelp(operations: readonly Operation[], apiVersion: string): string {
  const tags = [...new Set(operations.map(({ tag }) => tag))];
  return [
    `apigate ${CLI_VERSION} (API ${apiVersion})\n`,
    LOCAL_HELP,
    ...tags.map((tag) =>
      groupHelp(
        tag,
        operations.filter((operation) => operation.tag === tag),
      ),
    ),
    FLAG_HELP,
  ].join("\n");
}
