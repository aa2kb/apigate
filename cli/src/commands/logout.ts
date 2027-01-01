import type { Session } from "../session.ts";

/** `apigate logout`: forgets the saved token and keeps the rest of the workspace. */
export async function logout({ io, name, save, saved, store }: Session): Promise<number> {
  if (store.workspaces[name]) await save({ ...saved, token: undefined });
  io.out("Signed out.\n");
  return 0;
}
