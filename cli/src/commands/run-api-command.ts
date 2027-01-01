import { loadDocument } from "../api/load-document.ts";
import type { Operation } from "../api/operation.ts";
import { operations as listOperations } from "../api/operations.ts";
import { CliError } from "../cli-error.ts";
import type { Context } from "../context.ts";
import { hasFlag } from "../has-flag.ts";
import { parseArguments } from "../parse-arguments.ts";
import type { CommandLine } from "../session.ts";
import { commandHelp } from "./command-help.ts";
import { runOperation } from "./run-operation.ts";
import { showHelp } from "./show-help.ts";

/** The longest command that the words start with, so `keys list` wins over `keys`. */
function findOperation(
  operations: readonly Operation[],
  words: readonly string[],
): Operation | undefined {
  return operations
    .filter(({ command }) => command.every((word, index) => word === words[index]))
    .toSorted((left, right) => right.command.length - left.command.length)[0];
}

function switchNames({ body, query }: Operation): string[] {
  return [...query, ...body].filter(({ kind }) => kind === "boolean").map(({ flag }) => flag);
}

/** Runs one command of the live API, or shows its help. */
export async function runApiCommand(
  context: Context,
  { argv, words }: CommandLine,
  globalSwitches: ReadonlySet<string>,
): Promise<number> {
  const { base, io } = context;
  const document = await loadDocument(io, base);
  const operations = listOperations(document);
  if (words.length === 0 || words[0] === "help") {
    io.out(showHelp(operations, words.slice(1), document.info?.version ?? "?"));
    return 0;
  }
  const operation = findOperation(operations, words);
  if (!operation) {
    throw new CliError(`Unknown command "${words.join(" ")}". Run \`apigate help\`.`);
  }
  const switches = new Set([...globalSwitches, ...switchNames(operation)]);
  const { flags, positionals } = parseArguments(argv.slice(operation.command.length), switches);
  if (hasFlag(flags, "help")) {
    io.out(commandHelp(operation));
    return 0;
  }
  return runOperation({ ...context, flags }, operation, positionals);
}
