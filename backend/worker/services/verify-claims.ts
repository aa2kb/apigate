import { errors, jwtVerify } from "jose";
import type { JWTPayload } from "jose";

import { importRsaKey } from "../lib/import-rsa-key";
import type { Rule } from "../schemas-identity";
import { writeLog } from "../write-log";

const LONGEST_TOKEN = 8192;

/** The verified claims of the identity token on a request, or null when there is none that can be trusted. */
export async function verifyClaims(req: Request, jwt: Rule["jwt"]): Promise<JWTPayload | null> {
  if (!jwt) return null;
  const { issuer, audience, header, publicKey } = jwt;
  const token = req.headers.get(header)?.replace(/^Bearer /i, "") ?? "";
  if (token === "" || token.length > LONGEST_TOKEN) return null;
  const requiredClaims = ["exp", "sub"];
  try {
    const key = await importRsaKey(publicKey);
    const options = { algorithms: ["RS256"], issuer, audience, requiredClaims };
    const { payload } = await jwtVerify(token, key, options);
    return typeof payload.sub === "string" ? payload : null;
  } catch (error) {
    // Callers send expired and foreign tokens every day. Anything else is a fault on our side.
    if (!(error instanceof errors.JOSEError)) {
      writeLog({ level: "error", operation: "identity.claims", error });
    }
    return null;
  }
}
