import type { Db } from "../../../db/client";
import { pathGroups } from "../../../db/schema";
import type { PathGroupRow } from "../../../db/schema";
import { badRequest, conflict } from "../../lib/errors";
import { newId } from "../../lib/ids";
import { MAX_RULES_PER_TEAM, validateName } from "../../lib/path-groups";
import type { RuleDef } from "../../lib/path-groups";
import { requirePresent } from "../../lib/require-present";
import { DAY, now } from "../../lib/time";
import { listPathGroups } from "../path-groups";

type NewPathGroup = {
  teamId: string;
  createdBy: string;
  name: string;
  rule: RuleDef;
  regroupDays?: number | undefined;
};

function checkRoomFor(rule: RuleDef, existing: PathGroupRow[]): void {
  if (existing.length >= MAX_RULES_PER_TEAM) {
    throw conflict(`A team can have at most ${MAX_RULES_PER_TEAM} groups. Remove one first.`);
  }
  const isTaken = existing.some(
    (group) =>
      group.method === rule.method && group.kind === rule.kind && group.pattern === rule.pattern,
  );
  if (isTaken) throw conflict("A group with this method and pattern already exists");
}

/** Saves a group. It applies from now on, or also to the last `regroupDays` days. */
export async function createPathGroup(
  db: Db,
  { teamId, createdBy, name, rule, regroupDays = 0 }: NewPathGroup,
): Promise<PathGroupRow> {
  const nameError = validateName(name);
  if (nameError) throw badRequest(nameError);
  checkRoomFor(rule, await listPathGroups(db, teamId));
  const createdAt = now();
  const [row] = await db
    .insert(pathGroups)
    .values({
      id: newId("pg"),
      teamId,
      name: name.trim(),
      method: rule.method,
      kind: rule.kind,
      pattern: rule.pattern,
      appliesFrom: createdAt - regroupDays * DAY,
      createdBy,
      createdAt,
    })
    .returning();
  return requirePresent(row, "new group");
}
