import { z } from "zod";

const message = z.object({ content: z.string() });
const review = z.object({ messages: z.tuple([z.unknown(), message], z.unknown()) });
const entries = z.array(z.unknown());

/** Retain the exact outbound content for privacy assertions and check the batched items. */
export function readReviewBatch(body: unknown): { payload: string; items: unknown[] } {
  if (typeof body !== "string") throw new TypeError("Missing JSON review request");
  const { messages } = review.parse(JSON.parse(body));
  const payload = messages[1].content;
  return { payload, items: entries.parse(JSON.parse(payload)) };
}
