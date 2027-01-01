import { tokenStub } from "../gateway/token-stub";
import type { Bindings } from "../types";
import { directoryName } from "./snapshot";

/** Asks the publication object to write every change to the gateway directory, when there is one. */
export async function refreshDirectory(env: Bindings): Promise<void> {
  if (env.GATEWAY_KV) await tokenStub(env, directoryName).publishDirectory(false);
}
