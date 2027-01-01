import { and, eq } from "drizzle-orm";

import type { Db } from "../../../db/client";
import { identityRules } from "../../../db/schema";
import { conflict } from "../../lib/errors";
import { labels } from "../../schemas-identity";
import type { Rule } from "../../schemas-identity";
import { recordAudit } from "../audit";
import { getIdentitySettings } from "../identity-rule";
import { addToHistory } from "./add-to-history";
import { checkRule } from "./check-rule";
import { describeField } from "./describe-field";
import { endpointRule } from "./endpoint-rule";
import type { TeamEndpoint } from "./endpoint-rule";

/** A new rule, who saves it and the revision it was based on. */
type RuleChange = { by: string; revision: number; rule: Rule };

function describeTrust({ jwt, server }: Rule): string {
  if (!jwt && !server) return "Disabled";
  const token = jwt ? `JWT ${jwt.issuer} via ${jwt.header} ` : "";
  return `${token}${server ? `Trusted server ${server.namespace} via ${server.keyId}` : ""}`;
}

function describeRule(rule: Rule): string {
  const fields = labels.flatMap((field) => {
    const mapping = rule.fields[field];
    return mapping ? [`${field} ${describeField(mapping)}`] : [];
  });
  const mode = rule.automatic ? "Automatic" : "Manual";
  return `${mode} · ${rule.kind} · ${describeTrust(rule)} · ${fields.join(", ")}`;
}

/** Writes the rule when nobody saved another revision meanwhile; returns whether it was written. */
async function writeRule(
  db: Db,
  values: typeof identityRules.$inferInsert & TeamEndpoint,
  revision: number,
): Promise<boolean> {
  const written =
    revision === 0
      ? await db.insert(identityRules).values(values).onConflictDoNothing().returning()
      : await db
          .update(identityRules)
          .set(values)
          .where(and(endpointRule(values), eq(identityRules.revision, revision)))
          .returning();
  return written.length > 0;
}

/** Saves how users of an endpoint are recognised. Refuses a change that was based on an older revision. */
export async function saveRule(db: Db, endpoint: TeamEndpoint, change: RuleChange): Promise<void> {
  const { teamId, endpointId } = endpoint;
  const { by, revision, rule } = change;
  const current = await getIdentitySettings(db, teamId, endpointId);
  if (current.revision !== revision) {
    throw conflict("Identity settings changed. Reload before saving.");
  }
  await checkRule(rule, current);
  const entry = { by, at: Date.now(), details: describeRule(rule) };
  const values = {
    teamId,
    endpointId,
    config: rule,
    revision: revision + 1,
    history: addToHistory(entry, current.history),
    status: "Pending",
    reviewed: 0,
  };
  if (!(await writeRule(db, values, revision))) {
    throw conflict("Identity settings changed. Reload before saving.");
  }
  await recordAudit(db, {
    teamId,
    integrationId: endpointId,
    actorUserId: by,
    action: "identity.changed",
    metadata: { revision: revision + 1, automatic: rule.automatic },
  });
}
