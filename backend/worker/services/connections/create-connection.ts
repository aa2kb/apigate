import { connections } from "../../../db/schema";
import type { Connection } from "../../../db/schema";
import { badRequest } from "../../lib/errors";
import { newId } from "../../lib/ids";
import { requirePresent } from "../../lib/require-present";
import { now } from "../../lib/time";
import { isStaticProvider, staticProblem } from "../../providers/static";
import { blankToNull } from "../blank-to-null";
import type { EncryptedStore } from "../encrypted-store";
import { checkPatch } from "./check-patch";
import type { ConnectionPatch } from "./check-patch";
import { isComplete } from "./is-complete";
import { requireProvider } from "./require-provider";

type NewConnection = ConnectionPatch & {
  teamId: string;
  name: string;
  provider?: string | undefined;
  createdBy: string;
};

/** A saved credential works at once and can't be saved incomplete; a sign-in starts as a draft until every field is filled in. */
function firstStatus(
  row: Pick<Connection, "provider" | "clientId" | "clientSecretEnc" | "providerConfig">,
): Connection["status"] {
  if (!isStaticProvider(row.provider)) return isComplete(row) ? "ready" : "draft";
  const problem = staticProblem(row);
  if (problem) throw badRequest(problem);
  return "connected";
}

/** Saves a new connection with its secret encrypted. */
export async function createConnection(
  { db, cipher }: EncryptedStore,
  input: NewConnection,
): Promise<Connection> {
  const provider = input.provider ?? "oauth2";
  const isStatic = isStaticProvider(provider);
  if (!isStatic) requireProvider(provider);
  checkPatch(input);
  const createdAt = now();
  const secret = input.clientSecret?.trim();
  const credentials = {
    provider,
    clientId: blankToNull(input.clientId?.trim()),
    clientSecretEnc: secret ? await cipher.encrypt(secret) : null,
    providerConfig: input.providerConfig ?? null,
  };
  const [created] = await db
    .insert(connections)
    .values({
      ...credentials,
      id: newId("cn"),
      teamId: input.teamId,
      name: input.name.trim(),
      status: firstStatus(credentials),
      createdBy: input.createdBy,
      createdAt,
      updatedAt: createdAt,
      connectedAt: isStatic ? createdAt : null,
    })
    .returning();
  return requirePresent(created, "new connection");
}
