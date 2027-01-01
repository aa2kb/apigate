/** A saved file that the CLI cannot read or write, with the reason in plain words. */
export class StoreError extends Error {
  override readonly name = "StoreError";
}
