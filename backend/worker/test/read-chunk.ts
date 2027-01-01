/** Read exactly one expected gateway chunk, leaving the rest of the stream untouched. */
export async function readChunk(reader: ReadableStreamDefaultReader<unknown>): Promise<string> {
  const chunk = await reader.read();
  if (chunk.done) throw new Error("Stream ended before the expected chunk");
  if (!(chunk.value instanceof Uint8Array)) throw new TypeError("Expected a byte chunk");
  return new TextDecoder().decode(chunk.value);
}
