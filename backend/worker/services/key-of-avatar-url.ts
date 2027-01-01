import { AVATAR_PATH, isAvatarKey } from "./avatar-files";

/** The R2 key behind one of our photo URLs, else null (no photo, or an outside URL). */
export function keyOfAvatarUrl(url: string | null | undefined): string | null {
  if (!url?.startsWith(AVATAR_PATH)) return null;
  const key = url.slice(AVATAR_PATH.length);
  return isAvatarKey(key) ? key : null;
}
