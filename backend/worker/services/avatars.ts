import { eq } from "drizzle-orm";

import type { Db } from "../../db/client";
import { users } from "../../db/schema";
import type { User } from "../../db/schema";
import { badRequest } from "../lib/errors";
import { randomId } from "../lib/ids";
import { now } from "../lib/time";
import { AVATAR_MAX_BYTES, AVATAR_PATH, AVATAR_TYPES } from "./avatar-files";
import { keyOfAvatarUrl } from "./key-of-avatar-url";
import { sniffAvatar } from "./sniff-avatar";

/** Stores a new photo, points the user at it and deletes the old one. Returns the new URL. */
export async function saveAvatar(
  bucket: R2Bucket,
  db: Db,
  user: User,
  bytes: Uint8Array,
): Promise<string> {
  if (bytes.byteLength === 0) throw badRequest("Empty file");
  if (bytes.byteLength > AVATAR_MAX_BYTES) throw badRequest("Photo is larger than 512 KB");
  const ext = sniffAvatar(bytes);
  if (!ext) throw badRequest("Use a WebP, PNG or JPEG image");
  const key = `${user.id}/${randomId(16)}.${ext}`;
  const url = AVATAR_PATH + key;
  await bucket.put(key, bytes, {
    httpMetadata: {
      contentType: AVATAR_TYPES[ext],
      cacheControl: "public, max-age=31536000, immutable",
    },
  });
  await setImage(db, user.id, url);
  await deleteKey(bucket, keyOfAvatarUrl(user.imageUrl));
  return url;
}

/** Clears the user's photo and deletes the file. */
export async function removeAvatar(bucket: R2Bucket, db: Db, user: User): Promise<void> {
  await setImage(db, user.id, null);
  await deleteKey(bucket, keyOfAvatarUrl(user.imageUrl));
}

async function setImage(db: Db, userId: string, imageUrl: string | null): Promise<void> {
  await db
    .update(users)
    .set({ imageUrl, updatedAt: new Date(now()) })
    .where(eq(users.id, userId));
}

async function deleteKey(bucket: R2Bucket, key: string | null): Promise<void> {
  if (key) await bucket.delete(key);
}
