import { describe, expect, it } from "vitest";

import { draftFromDescription, maskedRoutes } from "./path-group-ai";

const reply = (content: unknown, ok = true) =>
  (async () =>
    new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(content) } }] }), {
      status: ok ? 200 : 500,
    })) as unknown as typeof fetch;

describe("AI path group draft", () => {
  it("sends only the description and masked routes, never keys or raw IDs", async () => {
    let sent = "";
    const fetcher = (async (_url: string, init: RequestInit) => {
      sent = String(init.body);
      expect((init.headers as Record<string, string>).Authorization).toBe("Bearer sk-test");
      return new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  name: "Recipe pages",
                  method: "GET",
                  pattern: "/recipes/{recipeName}",
                }),
              },
            },
          ],
        }),
      );
    }) as unknown as typeof fetch;
    const context = maskedRoutes(
      [{ path: "/task/8841/dessert" }, { path: "/users/jane@example.com/profile" }],
      [],
    );
    const draft = await draftFromDescription(
      { OPENAI_API_KEY: "sk-test" },
      "recipe pages by name",
      context,
      fetcher,
    );
    expect(draft).toEqual({
      name: "Recipe pages",
      method: "GET",
      pattern: "/recipes/{recipeName}",
    });
    expect(sent).toContain("/task/{id}/dessert");
    expect(sent).not.toContain("8841");
    expect(sent).not.toContain("jane@example.com");
    expect(sent).not.toContain("sk-test");
  });

  it("rejects an unusable draft and a failing model, and needs a key", async () => {
    await expect(draftFromDescription({}, "x", [], reply({}))).rejects.toMatchObject({
      status: 503,
      code: "ai_unavailable",
    });
    await expect(
      draftFromDescription(
        { OPENAI_API_KEY: "k" },
        "x",
        [],
        reply({ name: "n", method: "GET", pattern: "/a/b" }),
      ),
    ).rejects.toMatchObject({ code: "ai_failed" });
    await expect(
      draftFromDescription({ OPENAI_API_KEY: "k" }, "x", [], reply({}, false)),
    ).rejects.toMatchObject({ code: "ai_failed" });
  });

  it("falls back to a default name and ANY for odd values", async () => {
    const draft = await draftFromDescription(
      { OPENAI_API_KEY: "k" },
      "x",
      [],
      reply({ name: "", method: "TRACE", pattern: "/a/{id}" }),
    );
    expect(draft).toEqual({ name: "New group", method: "ANY", pattern: "/a/{id}" });
  });
});
