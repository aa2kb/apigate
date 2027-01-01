import { afterEach, describe, expect, it, vi } from "vitest";

import { ErrorSchema } from "../schemas";
import { ActivityPageSchema } from "../schemas-activity";
import { GroupListSchema, GroupSchema } from "../schemas-groups";
import { readReply } from "../test/read-reply";
import { request } from "../test/request";
import { teamWithRoles } from "../test/team";

vi.mock("../email/send", async () => (await import("../test/fake-email")).fakeEmailModule());

const json = (res: Response): Promise<unknown> => res.json();
afterEach(() => vi.restoreAllMocks());

describe("path groups", () => {
  it("creates, lists, rejects duplicates and removes a group, and records activity", async () => {
    const { teamId, admin, member } = await teamWithRoles("grp");
    const base = `/api/teams/${teamId}/groups`;
    const rule = { name: "Task desserts", method: "GET", pattern: "/task/{id}/dessert" };

    const created = await request(base, { method: "POST", as: admin.as, json: rule });
    expect(created.status).toBe(201);
    const group = await readReply(created, GroupSchema);
    expect(group).toMatchObject({
      name: "Task desserts",
      method: "GET",
      kind: "pattern",
      pattern: "/task/{id}/dessert",
    });
    expect(group.id).toMatch(/^pg_[0-9a-z]{16}$/);
    expect(group.appliesFrom).toBe(group.createdAt);

    expect((await request(base, { method: "POST", as: admin.as, json: rule })).status).toBe(409);

    const list = await readReply(await request(base, { as: member.as }), GroupListSchema);
    expect(list.groups.map((item) => item.id)).toEqual([group.id]);
    expect(list.limit).toBe(50);

    const response = await request(`/api/teams/${teamId}/activity`, { as: admin.as });
    const { events } = await readReply(response, ActivityPageSchema);
    expect(events.map((event) => event.action)).toContain("group.created");

    const deleteGroup = (as: string): Promise<Response> =>
      request(`${base}/${group.id}`, { method: "DELETE", as });
    expect((await deleteGroup(member.as)).status).toBe(403);
    expect((await deleteGroup(admin.as)).status).toBe(200);
    expect((await deleteGroup(admin.as)).status).toBe(404);
    expect(await json(await request(base, { as: admin.as }))).toHaveProperty("groups", []);
  });

  it("regroups retained traffic from the chosen number of days", async () => {
    const { teamId, admin } = await teamWithRoles("grp2");
    const group = await readReply(
      await request(`/api/teams/${teamId}/groups`, {
        method: "POST",
        as: admin.as,
        json: { name: "Digits", regex: "^/task/[0-9]{1,8}/dessert$", regroupDays: 7 },
      }),
      GroupSchema,
    );
    expect(group).toMatchObject({ kind: "regex", method: "ANY" });
    expect(group.createdAt - group.appliesFrom).toBe(7 * 86_400_000);
  });

  it("refuses rules that are unsupported, unsafe or ambiguous", async () => {
    const { teamId, admin } = await teamWithRoles("grp3");
    const post = (payload: unknown): Promise<Response> =>
      request(`/api/teams/${teamId}/groups`, { method: "POST", as: admin.as, json: payload });
    expect((await post({ name: "x", pattern: "/a/b" })).status).toBe(400);
    expect((await post({ name: "x", regex: "^/(a+)+$" })).status).toBe(400);
    expect((await post({ name: "x", pattern: "/a/{id}", regex: "^/a/[0-9]{1,3}$" })).status).toBe(
      400,
    );
    expect((await post({ name: "x" })).status).toBe(400);
    expect((await post({ name: "", pattern: "/a/{id}" })).status).toBe(400);
    const bad = await readReply(await post({ name: "x", regex: "^/a/.*$" }), ErrorSchema);
    expect(bad.error.message).toMatch(/bounded/);
  });

  it("previews without analytics configured and suggests from samples", async () => {
    const { teamId, admin, member } = await teamWithRoles("grp4");
    const preview = await request(`/api/teams/${teamId}/groups/preview`, {
      method: "POST",
      as: member.as,
      json: { pattern: "/task/{id}/dessert" },
    });
    expect(preview.status).toBe(200);
    expect(await json(preview)).toMatchObject({
      available: false,
      days: 7,
      requests: 0,
      paths: 0,
      matches: [],
      numericHint: null,
    });

    const draft = await json(
      await request(`/api/teams/${teamId}/groups/suggest`, {
        method: "POST",
        as: admin.as,
        json: { samples: ["/task/1/dessert", "/task/2/dessert", "/task/3/dessert"] },
      }),
    );
    expect(draft).toMatchObject({ source: "samples", pattern: "/task/{id}/dessert" });
    expect(draft).toHaveProperty("segments", [
      { text: "task", variable: false },
      { text: "1", variable: true },
      { text: "dessert", variable: false },
    ]);

    expect(
      (
        await request(`/api/teams/${teamId}/groups/suggest`, {
          method: "POST",
          as: admin.as,
          json: { samples: ["/a/1", "/b/2", "/c"] },
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await request(`/api/teams/${teamId}/groups/suggest`, {
          method: "POST",
          as: member.as,
          json: { description: "recipes" },
        })
      ).status,
    ).toBe(403);
  });

  it("answers ai_unavailable for descriptions when no OpenAI key is set", async () => {
    const { teamId, admin } = await teamWithRoles("grp5");
    const res = await request(`/api/teams/${teamId}/groups/suggest`, {
      method: "POST",
      as: admin.as,
      json: { description: "recipe pages by name" },
    });
    expect(res.status).toBe(503);
    expect(await json(res)).toHaveProperty("error.code", "ai_unavailable");
  });
});
