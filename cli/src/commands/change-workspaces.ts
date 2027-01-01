import type { Session } from "../session.ts";
import type { Store } from "../store/store.ts";
import { unknownWorkspace } from "../unknown-workspace.ts";

function withoutWorkspace({ defaultWorkspace, workspaces }: Store, name: string): Store {
  const { [name]: _removed, ...rest } = workspaces;
  return defaultWorkspace && defaultWorkspace !== name
    ? { workspaces: rest, defaultWorkspace }
    : { workspaces: rest };
}

/** `apigate workspaces use|remove <name>`: changes the saved file and nothing on the server. */
export async function changeWorkspaces(
  { io, store }: Session,
  action: "remove" | "use",
  name: string,
): Promise<void> {
  if (!store.workspaces[name]) throw unknownWorkspace(store, name);
  if (action === "use") {
    await io.writeConfig({ ...store, defaultWorkspace: name });
    io.out(`Default workspace: ${name}\n`);
    return;
  }
  await io.writeConfig(withoutWorkspace(store, name));
  io.out(
    `Removed workspace ${name} from this computer. Its token still works until you delete it (apigate tokens delete).\n`,
  );
}
