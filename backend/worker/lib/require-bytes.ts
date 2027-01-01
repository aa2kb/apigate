/** One chunk of a request or response body. The platform's types leave open what a body streams. */
export function requireBytes(chunk: unknown): Uint8Array {
  if (!(chunk instanceof Uint8Array)) throw new TypeError("A body must stream bytes");
  return chunk;
}
