/** Profile photos: allowed formats, size limit and how a stored photo maps to its public URL. */

export const AVATAR_MAX_BYTES = 512 * 1024;
export const AVATAR_PATH = "/api/avatars/";

const TYPES = { webp: "image/webp", png: "image/png", jpg: "image/jpeg" } as const;
export type AvatarExt = keyof typeof TYPES;

const KEY = /^us_[0-9a-z]{16}\/[0-9a-z]{16}\.(webp|png|jpg)$/;

const startsWith = (b: Uint8Array, sig: number[], at = 0) => sig.every((v, i) => b[at + i] === v);

/** The image format from the file's first bytes (not the client's content-type). */
export function sniffAvatar(bytes: Uint8Array): AvatarExt | null {
  if (
    startsWith(bytes, [0x52, 0x49, 0x46, 0x46]) &&
    startsWith(bytes, [0x57, 0x45, 0x42, 0x50], 8)
  ) {
    return "webp";
  }
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "png";
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) return "jpg";
  return null;
}

export const contentTypeOf = (ext: AvatarExt) => TYPES[ext];

/** R2 key of a new photo: "us_…/random.webp". */
export const avatarKey = (userId: string, fileId: string, ext: AvatarExt) =>
  `${userId}/${fileId}.${ext}`;

export const isAvatarKey = (key: string) => KEY.test(key);

export const avatarUrl = (key: string) => `${AVATAR_PATH}${key}`;

/** The R2 key behind one of our photo URLs, else null (no photo, or an outside URL). */
export function keyOfAvatarUrl(url: string | null | undefined): string | null {
  if (!url?.startsWith(AVATAR_PATH)) return null;
  const key = url.slice(AVATAR_PATH.length);
  return isAvatarKey(key) ? key : null;
}

export const isAvatarUrl = (url: unknown): boolean =>
  typeof url === "string" && keyOfAvatarUrl(url) !== null;
