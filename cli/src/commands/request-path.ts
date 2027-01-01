import type { Operation } from "../api/operation.ts";
import type { Context } from "../context.ts";
import { resolveTeam } from "./resolve-team.ts";

/** Fills the path of an operation. The forwarded path of a gateway call keeps its slashes and query. */
export async function requestPath(
  context: Context,
  operation: Operation,
  positionals: readonly string[],
): Promise<string> {
  const values = new Map(
    operation.positional.map((field, index) => [field.name, positionals[index] ?? ""]),
  );
  if (operation.teamScoped) values.set("teamId", await resolveTeam(context));
  return operation.path.replaceAll(/\{(\w+)\}/g, (_match, name: string) => {
    const value = values.get(name) ?? "";
    return name === "path" ? value.replace(/^\/+/, "") : encodeURIComponent(value);
  });
}
