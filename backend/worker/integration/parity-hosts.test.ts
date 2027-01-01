import { env } from "cloudflare:workers";
import { afterAll, describe, expect, it as bare, vi } from "vitest";

import { ErrorSchema } from "../schemas";
import { CustomDomainSchema, TeamDomainsSchema } from "../schemas-domains";
import { fakeSaas } from "../test/fake-saas";
import { readReply } from "../test/read-reply";
import { FELL_THROUGH, request } from "../test/request";
import { teamWithRoles } from "../test/team";

vi.mock("../email/send", async () => (await import("../test/fake-email")).fakeEmailModule());
vi.mock("../services/cloudflare-saas", async () =>
  (await import("../test/fake-saas")).fakeSaasModule(),
);

const bindings: typeof env & { UNKNOWN_HOSTS?: string } = env;
const INTEGRATION = `in_${"0".repeat(16)}`;
const CUSTOM = "gw.parity-hosts.example";

/** A team and its hosts, shared by the tests of this file. */
const it = bare.extend("parity", { scope: "file" }, async () => {
  bindings.UNKNOWN_HOSTS = "reject"; // as in production
  const team = await teamWithRoles("hosts");
  const base = `/api/teams/${team.teamId}/domains`;
  const { slug } = await readReply(await request(base, { as: team.owner.as }), TeamDomainsSchema);
  const domain = await readReply(
    await request(base, { method: "POST", as: team.owner.as, json: { hostname: CUSTOM } }),
    CustomDomainSchema,
  );
  fakeSaas.activate(CUSTOM);
  await request(`${base}/${domain.id}/check`, { method: "POST", as: team.owner.as });
  const hosts: Record<string, string | undefined> = {
    app: undefined,
    "team domain": `${slug}.localhost`,
    "custom domain": CUSTOM,
    unknown: "nobody.example",
  };
  return { team, hosts };
});
afterAll(() => {
  delete bindings.UNKNOWN_HOSTS;
});

/** What the caller sees: "page" = handed back to Void (static files and the SPA). */
async function answer(res: Response): Promise<string> {
  if (res.status === FELL_THROUGH) return "page";
  const type = res.headers.get("content-type") ?? "";
  const body = await res.text(); // empty for HEAD
  if (!type.includes("json") || !body) return String(res.status);
  const code = ErrorSchema.safeParse(JSON.parse(body)).data?.error.code;
  return code ? `${res.status} ${code}` : `${res.status}`;
}

/**
 * Method and path on each kind of host. After an intended change:
 * `pnpm exec vitest run --project worker parity-hosts -u` and review the diff.
 */
const requestsOf = (teamId: string): string[] => [
  "GET /",
  "GET /app/teams/x/dashboard",
  "GET /teams/x/dashboard",
  "GET /sign-in",
  "GET /favicon.ico",
  "GET /assets/app.js",
  "GET /docs",
  "GET /llms.txt",
  "GET /api/health",
  "HEAD /api/health",
  "OPTIONS /api/health",
  "GET /api/openapi.json",
  "GET /api/nope",
  "POST /api/health",
  "OPTIONS /api/teams",
  `GET /${INTEGRATION}/api/router/me`,
  `HEAD /${INTEGRATION}/api/router/me`,
  `OPTIONS /${INTEGRATION}/api/router/me`,
  `GET /${teamId}/${INTEGRATION}/api/router/me`,
  `OPTIONS /${teamId}/${INTEGRATION}/api/router/me`,
  `GET /${teamId}/${INTEGRATION}/api/callback`,
];

describe("parity: hosts and API edges", () => {
  it("answers each host as before", async ({ parity: { team, hosts } }) => {
    const lines: string[] = [];
    for (const line of requestsOf(team.teamId)) {
      const [method, path] = line.split(" ") as [string, string];
      const cells: string[] = [];
      for (const [name, host] of Object.entries(hosts)) {
        cells.push(
          `${name}: ${await answer(await request(path, { method, ...(host && { host }) }))}`,
        );
      }
      lines.push(`${line.replace(team.teamId, "{teamId}")} | ${cells.join(" | ")}`);
    }
    await expect(`${lines.join("\n")}\n`).toMatchFileSnapshot("../parity-hosts.snapshot.txt");
  });

  it("does not accept the session cookie on the API", async ({ parity: { team } }) => {
    const token = team.owner.as.replace("Bearer ", "");
    const res = await request("/api/me", { headers: { cookie: `__session=${token}` } });
    expect(await answer(res)).toBe("401 unauthorized");
  });
});
