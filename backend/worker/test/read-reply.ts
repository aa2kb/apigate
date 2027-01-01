import type { z } from "zod";

/** Reads the JSON body of a response and checks that it has the shape the test needs. */
export async function readReply<Shape extends z.ZodType>(
  response: Response,
  shape: Shape,
): Promise<z.output<Shape>> {
  return shape.parse(await response.json());
}
