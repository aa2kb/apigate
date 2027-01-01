import { expect, it, vi } from "vitest";

import { draftFromDescription } from "./path-group-ai";

const answer = (draft: unknown): Response =>
  Response.json({ choices: [{ message: { content: JSON.stringify(draft) } }] });

const draftFrom = (reply: Response): ReturnType<typeof draftFromDescription> =>
  draftFromDescription({ apiKey: "k", fetcher: async () => reply }, "x", []);

it("sends only the description and masked routes, never the key", async () => {
  const draft = { name: "Recipe pages", method: "GET", pattern: "/recipes/{recipeName}" };
  const fetcher = vi.fn<typeof fetch>().mockResolvedValue(answer(draft));
  const routes = ["/task/{id}/dessert"];
  expect(
    await draftFromDescription({ apiKey: "sk-test", fetcher }, "recipe pages by name", routes),
  ).toEqual(draft);
  const init = fetcher.mock.calls[0]?.[1];
  expect(init?.headers).toHaveProperty("Authorization", "Bearer sk-test");
  expect(init?.body).toContain("recipe pages by name");
  expect(init?.body).toContain("/task/{id}/dessert");
  expect(init?.body).not.toContain("sk-test");
});

it("rejects an unusable draft and a failing model, and needs a key", async () => {
  await expect(draftFromDescription({ apiKey: undefined }, "x", [])).rejects.toMatchObject({
    status: 503,
    code: "ai_unavailable",
  });
  const unusable = answer({ name: "n", method: "GET", pattern: "/a/b" });
  await expect(draftFrom(unusable)).rejects.toMatchObject({ code: "ai_failed" });
  const failed = new Response(null, { status: 500 });
  await expect(draftFrom(failed)).rejects.toMatchObject({ code: "ai_failed" });
});

it("falls back to a default name and ANY for odd values", async () => {
  const draft = await draftFrom(answer({ name: "", method: "TRACE", pattern: "/a/{id}" }));
  expect(draft).toEqual({ name: "New group", method: "ANY", pattern: "/a/{id}" });
});
