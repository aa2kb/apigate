import type { Db } from "../../../db/client";
import type { User } from "../../../db/schema";
import { keyOfAvatarUrl } from "../key-of-avatar-url";
import { deleteKey } from "./delete-key";
import { setImage } from "./set-image";

/** Clears the user's photo and deletes the file. */
export async function removeAvatar(bucket: R2Bucket, db: Db, user: User): Promise<void> {
  await setImage(db, user.id, null);
  await deleteKey(bucket, keyOfAvatarUrl(user.imageUrl));
}
