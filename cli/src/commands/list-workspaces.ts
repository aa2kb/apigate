import { maskSecret } from "../store/mask-secret.ts";
import type { Store } from "../store/store.ts";

type WorkspaceRow = {
  readonly default: boolean;
  readonly gatewayKey: string | null;
  readonly name: string;
  readonly team: string | null;
  readonly token: string | null;
  readonly url: string | null;
};

/** One row per saved workspace, with the secrets masked. */
export function listWorkspaces({ defaultWorkspace, workspaces }: Store): WorkspaceRow[] {
  return Object.keys(workspaces)
    .toSorted()
    .map((name) => {
      const { gatewayKey, team, token, url } = workspaces[name] ?? {};
      return {
        name,
        default: name === defaultWorkspace,
        url: url ?? null,
        team: team ?? null,
        token: maskSecret(token),
        gatewayKey: maskSecret(gatewayKey),
      };
    });
}
