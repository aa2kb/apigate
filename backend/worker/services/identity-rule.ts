import { and, eq } from "drizzle-orm";
import { importSPKI, jwtVerify } from "jose";

import type { Db } from "../../db/client";
import { identityRules, gatewayKeys } from "../../db/schema";
import { badRequest, conflict } from "../lib/errors";
import { labels, empty } from "../schemas-identity";
import type { Rule, Mapping, Field, Settings } from "../schemas-identity";
import { recordAudit } from "./audit";
import { getIntegration } from "./integrations";

const blocked =
  /authorization|cookie|password|secret|token|credential|(?:gateway|api)[-_]?key|bearer|signature|session|prototype|constructor|private|refresh|assertion|^cf-|^x-forwarded|^proxy-|^host$|^referer$|^origin$|^user-agent$/i;
export const describeField = (m: Mapping) => `${m.from} · ${m.path}`;
const scope = (teamId: string, endpointId: string) =>
  and(eq(identityRules.teamId, teamId), eq(identityRules.endpointId, endpointId));
export async function settings(db: Db, teamId: string, endpointId: string): Promise<Settings> {
  const { integration } = await getIntegration(db, teamId, endpointId);
  const saved = await db.query.identityRules.findFirst({ where: scope(teamId, endpointId) });
  const keys = (
    await db
      .select({
        id: gatewayKeys.id,
        name: gatewayKeys.name,
        endpoint: gatewayKeys.integrationId,
        expires: gatewayKeys.expiresAt,
      })
      .from(gatewayKeys)
      .where(eq(gatewayKeys.teamId, teamId))
  )
    .filter(
      (k) => (!k.endpoint || k.endpoint === endpointId) && (!k.expires || k.expires > Date.now()),
    )
    .map(({ id, name }) => ({ id, name }));
  const rule = saved?.config ?? empty;
  return {
    rule,
    keys,
    logging: integration.logRequests,
    revision: saved?.revision ?? 0,
    history: saved?.history ?? [],
    reviewed: saved?.reviewed ?? 0,
    status: integration.logRequests
      ? !rule.jwt && !rule.server
        ? "Awaiting trust"
        : !rule.automatic
          ? "Paused · Manual"
          : (saved?.status ?? "Pending")
      : "Logging off",
  };
}
async function importKey(pem: string) {
  if (
    !/^-----BEGIN PUBLIC KEY-----\s+[a-zA-Z0-9+/=\s]+-----END PUBLIC KEY-----$/.test(pem.trim())
  ) {
    throw Error();
  }
  const key = await importSPKI(pem.trim(), "RS256");
  if ((key.algorithm as { name: string; modulusLength: number }).modulusLength < 2048) {
    throw Error();
  }
  return key;
}
export async function validate(rule: Rule, current: Settings) {
  if (rule.server && !current.keys.some((k) => k.id === rule.server?.keyId)) {
    throw badRequest("Select an active server key for this endpoint");
  }
  if (rule.jwt) {
    const url = new URL(rule.jwt.issuer);
    if (
      url.protocol !== "https:" ||
      url.username ||
      url.password ||
      url.search ||
      url.hash ||
      blocked.test(rule.jwt.header.replace(/-token$/i, ""))
    ) {
      throw badRequest("Use an HTTPS issuer and separate identity header");
    }
    try {
      await importKey(rule.jwt.publicKey);
    } catch {
      throw badRequest("Provide a valid RSA public key of at least 2048 bits in SPKI PEM format");
    }
  }
  if (rule.jwt && rule.fields.id && rule.fields.id.from !== "jwt") {
    throw badRequest("When JWT verification is enabled, use the verified subject as ID");
  }
  if (rule.automatic && Object.keys(rule.fields).length > 0) {
    throw badRequest("Reset mappings before returning to automatic discovery");
  }
  if (!rule.automatic && Object.keys(rule.fields).length > 0 && !rule.fields.id) {
    throw badRequest("Map a stable ID first");
  }
  const sample = [];
  for (const field of labels) {
    const m = rule.fields[field];
    if (!m) continue;
    if (
      blocked.test(m.path) ||
      m.path.toLowerCase() === rule.jwt?.header.toLowerCase() ||
      /^(key|auth|sid|code|jwt|pin|otp|pwd|pass|access|url|hash|nonce|jti|aud|iss|exp|iat|nbf)$/i.test(
        m.path.split(".").pop()!,
      )
    ) {
      throw badRequest("Choose an identity field, never credentials");
    }
    if (m.from === "jwt" ? !rule.jwt : !rule.server) {
      throw badRequest("Configure trust for each source");
    }
    if (m.from === "jwt" && rule.fields.id?.from !== "jwt") {
      throw badRequest("Map the verified JWT subject as ID before other claims");
    }
    if (
      field === "id" &&
      (m.from === "jwt" ? m.path !== "sub" : /name|email|mail|phone/i.test(m.path))
    ) {
      throw badRequest("Use a stable ID or verified JWT sub");
    }
    sample.push({ field, source: describeField(m), value: "[redacted]" });
  }
  if (rule.automatic) {
    sample.push({
      field: "id",
      source: rule.jwt
        ? "jwt · sub"
        : rule.server
          ? "Trusted server · awaiting observation"
          : "Unidentified",
      value: "[redacted]",
    });
  }
  return { sample };
}
export async function saveRule(
  db: Db,
  teamId: string,
  endpointId: string,
  by: string,
  revision: number,
  config: Rule,
) {
  const current = await settings(db, teamId, endpointId);
  if (current.revision !== revision) {
    throw conflict("Identity settings changed. Reload before saving.");
  }
  await validate(config, current);
  const details = `${config.automatic ? "Automatic" : "Manual"} · ${config.kind} · ${
    config.jwt ? "JWT " + config.jwt.issuer + " via " + config.jwt.header + " " : ""
  }${
    config.server ? "Trusted server " + config.server.namespace + " via " + config.server.keyId : ""
  }${config.jwt || config.server ? "" : "Disabled"} · ${labels
    .flatMap((f) => (config.fields[f] ? [f + " " + describeField(config.fields[f])] : []))
    .join(", ")}`;
  const values = {
    teamId,
    endpointId,
    config,
    revision: revision + 1,
    history: [{ by, at: Date.now(), details }, ...current.history].slice(0, 20),
    status: "Pending",
    reviewed: 0,
  };
  const changed = revision
    ? await db
        .update(identityRules)
        .set(values)
        .where(and(scope(teamId, endpointId), eq(identityRules.revision, revision)))
        .returning()
    : await db.insert(identityRules).values(values).onConflictDoNothing().returning();
  if (changed.length === 0) throw conflict("Identity settings changed. Reload before saving.");
  await recordAudit(db, {
    teamId,
    integrationId: endpointId,
    actorUserId: by,
    action: "identity.changed",
    metadata: { revision: revision + 1, automatic: config.automatic },
  });
}
export async function claims(req: Request, rule: Rule) {
  if (!rule.jwt) return null;
  const { issuer, audience, header, publicKey } = rule.jwt;
  const token = req.headers.get(header)?.replace(/^Bearer /i, "");
  if (!token || token.length > 8192) return null;
  try {
    const { payload } = await jwtVerify(token, await importKey(publicKey), {
      algorithms: ["RS256"],
      issuer,
      audience,
      requiredClaims: ["exp", "sub"],
    });
    return typeof payload.sub === "string" ? payload : null;
  } catch {
    return null;
  }
}
export type Value = { field: Field; mapping: Mapping; value: string };
export function extract(
  mapping: Mapping,
  field: Field,
  req: Request,
  query: URLSearchParams,
  body: unknown,
  jwt: unknown,
): Value | null {
  const { from, path } = mapping;
  let value: unknown;
  if (from === "header") value = req.headers.get(path);
  else if (from === "query") {
    const values = query.getAll(path);
    if (values.length === 1) value = values[0];
  } else {
    value = from === "jwt" ? jwt : body;
    for (const p of path.split(".")) {
      if (!value || typeof value !== "object" || !Object.hasOwn(value, p)) return null;
      value = (value as Record<string, unknown>)[p];
    }
  }
  if (field === "id" && typeof value === "number" && Number.isSafeInteger(value)) {
    value = String(value);
  }
  if (
    typeof value !== "string" ||
    !value.trim() ||
    value.length > 160 ||
    value !== value.trim() ||
    /[\p{Cc}\p{Cf},]/u.test(value) ||
    /^(?:bearer |basic |sgw_|sk-|eyJ|apg_|apt_|-----BEGIN)/i.test(value)
  ) {
    return null;
  }
  if (
    field === "id" &&
    (/[\s@]/.test(value) || /^(?:anonymous|unknown|none|null|undefined|guest)$/i.test(value))
  ) {
    return null;
  }
  if (field === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) return null;
  return { field, mapping, value };
}
