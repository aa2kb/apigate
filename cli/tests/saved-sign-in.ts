import { readTeams } from "../../backend/worker/test/read-teams";
import { request } from "../../backend/worker/test/request";
import { signIn } from "../../backend/worker/test/sign-in";
import { newToken } from "./new-token";
import type { TestCli } from "./test-cli";

type Person = { email: string; firstName: string; workspace: string };
type SavedSignIn = { teams: Awaited<ReturnType<typeof readTeams>>; token: string };

/** Signs a new person up, saves the sign-in as a workspace of the CLI and returns its token and teams. */
export async function savedSignIn(cli: TestCli, person: Person): Promise<SavedSignIn> {
  const { as } = await signIn(person.email, person.firstName, "Ws");
  await request("/api/onboarding", { method: "POST", as });
  const token = await newToken(as);
  await cli.run("login", "--workspace", person.workspace, "--token", token);
  return { teams: await readTeams(as), token };
}
