import { createRoute } from "@hono/zod-openapi";

import * as fields from "../schema-fields";
import * as a from "../schemas-activity";
import { access } from "./access";
import { errors, session } from "./error-responses";
import { json } from "./json-response";

// ── Activity ─────────────────────────────────────────────────────────────────

export const listActivity = createRoute({
  method: "get",
  path: "/api/teams/{teamId}/activity",
  tags: ["Activity"],
  summary:
    "Team activity log, newest first: people, the hourly cron job and gateway calls (token refreshes)",
  ...access("member"),
  request: { params: fields.TeamParams, query: a.ActivityQuery },
  responses: { 200: json(a.ActivityPageSchema, "Events"), ...errors(400, ...session, 404) },
});
