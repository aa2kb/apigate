import type { Flags } from "./flags.ts";

type Flag = { name: string; takesNext: boolean; value: string | true };
type ParsedArguments = { flags: Flags; positionals: string[] };

const SWITCH_VALUES: ReadonlySet<string> = new Set(["true", "false"]);

function parseFlag(tokens: readonly string[], switches: ReadonlySet<string>): Flag {
  const [token = "", next] = tokens;
  const equals = token.indexOf("=");
  if (equals > 0) {
    return { name: token.slice(2, equals), takesNext: false, value: token.slice(equals + 1) };
  }
  const name = token.slice(2);
  const takesNext = switches.has(name)
    ? SWITCH_VALUES.has(next ?? "")
    : next?.startsWith("--") === false;
  return takesNext && next !== undefined
    ? { name, takesNext: true, value: next }
    : { name, takesNext: false, value: true };
}

/** Splits a command line into arguments and flags. A switch only takes the next word when it is true or false. */
export function parseArguments(
  tokens: readonly string[],
  switches: ReadonlySet<string>,
): ParsedArguments {
  const positionals: string[] = [];
  const flags = new Map<string, string | true>();
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i] ?? "";
    if (token.startsWith("--") && token !== "--") {
      const { name, takesNext, value } = parseFlag(tokens.slice(i, i + 2), switches);
      flags.set(name, value);
      if (takesNext) i++;
    } else {
      positionals.push(token);
    }
  }
  return { flags, positionals };
}
