import { eq } from "drizzle-orm";

import type { Db } from "../../db/client";
import { users } from "../../db/schema";
import type { User } from "../../db/schema";
import { badRequest } from "../lib/errors";
import { randomId } from "../lib/ids";
import { now } from "../lib/time";
import {
  AVATAR_MAX_BYTES,
  avatarKey,
  avatarUrl,
  contentTypeOf,
  keyOfAvatarUrl,
  sniffAvatar,
} from "./avatar-files";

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
  const key = avatarKey(user.id, randomId(16), ext);
  await bucket.put(key, bytes, {
    httpMetadata: {
      contentType: contentTypeOf(ext),
      cacheControl: "public, max-age=31536000, immutable",
    },
  });
  await setImage(db, user.id, avatarUrl(key));
  await deleteKey(bucket, keyOfAvatarUrl(user.imageUrl));
  return avatarUrl(key);
}

/** Clears the user's photo and deletes the file. */
export async function removeAvatar(bucket: R2Bucket, db: Db, user: User): Promise<void> {
  await setImage(db, user.id, null);
  await deleteKey(bucket, keyOfAvatarUrl(user.imageUrl));
}

function setImage(db: Db, userId: string, imageUrl: string | null) {
  return db
    .update(users)
    .set({ imageUrl, updatedAt: new Date(now()) })
    .where(eq(users.id, userId));
}

async function deleteKey(bucket: R2Bucket, key: string | null) {
  if (key) await bucket.delete(key);
}
