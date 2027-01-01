import { requireBytes } from "../require-bytes";

/** A whole body within the limit, or a stream that gives the same bytes as the original body. */
export type BoundedRead =
  | { complete: true; bytes: Uint8Array }
  | { complete: false; stream: ReadableStream<Uint8Array> };

function joinChunks(chunks: Uint8Array[], size: number): Uint8Array {
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  return bytes;
}

/** Replays the chunks that were read already, then goes on with the rest of the body. */
function resumeStream(
  chunks: Uint8Array[],
  reader: ReadableStreamDefaultReader<unknown>,
): ReadableStream<Uint8Array> {
  const queued = [...chunks];
  return new ReadableStream<Uint8Array>({
    pull: async (controller) => {
      const next = queued.shift();
      if (next) {
        controller.enqueue(next);
        return;
      }
      try {
        const read = await reader.read();
        if (read.done) controller.close();
        else controller.enqueue(requireBytes(read.value));
      } catch (error) {
        controller.error(error);
      }
    },
    cancel: async (reason) => reader.cancel(reason),
  });
}

/** Reads a body up to `limit` bytes. A bigger one comes back as a stream, so it can pass through unchanged. */
export async function readBounded(
  body: ReadableStream<unknown>,
  limit: number,
): Promise<BoundedRead> {
  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const read = await reader.read();
    if (read.done) return { complete: true, bytes: joinChunks(chunks, size) };
    const chunk = requireBytes(read.value);
    chunks.push(chunk);
    size += chunk.length;
    if (size > limit) return { complete: false, stream: resumeStream(chunks, reader) };
  }
}
