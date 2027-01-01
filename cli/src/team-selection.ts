import { replyField } from "./reply-field.ts";
import { replyText } from "./reply-text.ts";

type Missing = { kind: "missing"; message: string };
type Automatic = { kind: "automatic"; id: string } | Missing;
type Choice = { kind: "chosen"; id: string | undefined; label: string } | Missing;

function automatic(teams: readonly unknown[]): Automatic {
  const [only] = teams;
  if (teams.length === 1 && Boolean(only)) {
    return { kind: "automatic", id: replyText(replyField(only, "id"), "") };
  }
  const count = teams.length > 0 ? `You are in ${teams.length} teams` : "You are in no team";
  const lines = teams.map(
    (team) => `\n  ${String(replyField(team, "id"))}  ${String(replyField(team, "name"))}`,
  );
  return {
    kind: "missing",
    message: `${count}: pass --team <teamId> or run \`apigate use <team>\`.${lines.join("")}`,
  };
}

function matchesName(team: unknown, search: string): boolean {
  const name = replyField(team, "name");
  if (typeof name !== "string") {
    if (name === undefined || name === null) replyField(name, "toLowerCase");
    throw new TypeError("t.name.toLowerCase is not a function");
  }
  return name.toLowerCase() === search.toLowerCase();
}

function choose(teams: readonly unknown[], search: string): Choice {
  const match =
    teams.find((team) => replyField(team, "id") === search) ??
    teams.find((team) => matchesName(team, search));
  if (match === undefined) {
    const labels = teams.map(
      (team) => `${String(replyField(team, "name"))} (${String(replyField(team, "id"))})`,
    );
    return {
      kind: "missing",
      message: `No team "${search}". Your teams: ${labels.join(", ") || "none"}`,
    };
  }
  const id = replyField(match, "id");
  // The config writer only persists strings. The message still displays the server's value.
  return {
    kind: "chosen",
    id: typeof id === "string" ? id : undefined,
    label: `${String(replyField(match, "name"))} (${String(id)})`,
  };
}

/** Resolve the only team or an explicit choice. Match ids before inspecting names. */
export function teamSelection(value: unknown): Automatic;
export function teamSelection(value: unknown, search: string): Choice;
/** Use the requested lookup mode and retain its error message for a non-list response. */
export function teamSelection(value: unknown, search?: string): Automatic | Choice {
  if (Array.isArray(value)) {
    return search === undefined ? automatic(value) : choose(value, search);
  }
  if (search !== undefined) {
    if (value === null) replyField(value, "find");
    throw new TypeError("teams.find is not a function");
  }
  if (typeof value !== "string") throw new TypeError("teams is not iterable");
  if (value.length === 1) return { kind: "automatic", id: "" };
  throw new TypeError("teams.map is not a function");
}
