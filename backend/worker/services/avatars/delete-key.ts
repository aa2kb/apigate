/** Delete the previous avatar when it was stored in the bucket. */
export async function deleteKey(bucket: R2Bucket, key: string | null): Promise<void> {
  if (key) await bucket.delete(key);
}
