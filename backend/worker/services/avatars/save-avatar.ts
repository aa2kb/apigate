import type { Db } from "../../../db/client";
import type { User } from "../../../db/schema";
import { badRequest } from "../../lib/errors";
import { randomId } from "../../lib/ids";
import { AVATAR_MAX_BYTES, AVATAR_PATH, AVATAR_TYPES } from "../avatar-files";
import { keyOfAvatarUrl } from "../key-of-avatar-url";
import { sniffAvatar } from "../sniff-avatar";
import { deleteKey } from "./delete-key";
import { setImage } from "./set-image";

/** Stores a new photo, points the user at it and deletes the old one. Returns the new URL. */
export async function saveAvatar(
  { bucket, db }: { bucket: R2Bucket; db: Db },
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
