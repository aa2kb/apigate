/** Profile photos: allowed formats, size limit and how a stored photo maps to its public URL. */

export const AVATAR_MAX_BYTES = 512 * 1024;
export const AVATAR_PATH = "/api/avatars/";

export const AVATAR_TYPES = { webp: "image/webp", png: "image/png", jpg: "image/jpeg" } as const;
export type AvatarExt = keyof typeof AVATAR_TYPES;

const KEY = /^us_[0-9a-z]{16}\/[0-9a-z]{16}\.(webp|png|jpg)$/;

/** Accept keys in our public avatar namespace only. */
export const isAvatarKey = (key: string): boolean => KEY.test(key);
