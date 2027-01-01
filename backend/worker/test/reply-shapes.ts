import { z } from "zod";

const team = z.looseObject({ id: z.string(), name: z.string() });

/** The parts of our API replies that tests read. Every other field stays in the reply. */
export const replyShapes = {
  created: z.looseObject({ id: z.string() }),
  failure: z.looseObject({ error: z.looseObject({ code: z.string(), message: z.string() }) }),
  onboarding: z.looseObject({ createdTeam: z.looseObject({ id: z.string() }) }),
  teams: z.tuple([team], team),
  token: z.looseObject({ token: z.string() }),
} as const;
