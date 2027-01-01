import { badRequest } from "../../lib/errors";

/** The settings of a connection that people can change. */
export type ConnectionPatch = {
  name?: string | undefined;
  clientId?: string | undefined;
  clientSecret?: string | undefined;
  providerConfig?: Record<string, string> | null | undefined;
};

function checkSetting(key: string, value: string): void {
  if (!value) return;
  if (key.endsWith("Url") && !value.startsWith("https://")) {
    throw badRequest(`${key} must be an https:// URL`);
  }
  if (key !== "apiBaseUrl") return;
  const url = URL.parse(value);
  if (!url || url.username || url.password) {
    throw badRequest("apiBaseUrl must be an https:// URL without a user name or password");
  }
}

/** Refuses an empty name and addresses that are not plain https:// URLs. */
export function checkPatch(patch: ConnectionPatch): void {
  if (patch.name !== undefined && !patch.name.trim()) throw badRequest("Name can't be empty");
  for (const [key, value] of Object.entries(patch.providerConfig ?? {})) checkSetting(key, value);
}
