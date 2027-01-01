import type { Operation } from "../api/operation.ts";
import { CliError } from "../cli-error.ts";
import { commandHelp } from "./command-help.ts";
import { rootHelp } from "./root-help.ts";

/** The help that `apigate help [command]` prints. */
export function showHelp(
  operations: readonly Operation[],
  words: readonly string[],
  apiVersion: string,
): string {
  const name = words.join(" ");
  if (words.length === 0) return rootHelp(operations, apiVersion);
  const operation = operations.find(({ command }) => command.join(" ") === name);
  if (!operation) throw new CliError(`Unknown command "${name}". Run \`apigate help\`.`);
  return commandHelp(operation);
}
