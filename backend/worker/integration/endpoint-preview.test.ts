import { describe, expect, it as bare, vi } from "vitest";

import { TransformPreviewSchema } from "../schemas-rules";
import { fakeProvider } from "../test/fake-provider";
import { readPreview } from "../test/read-preview";
import { request } from "../test/request";
import { rule } from "./body-rule";
import { endpoint } from "./custom-endpoint";
import { rules } from "./endpoint-rules";
import { header } from "./header-rule";

vi.mock("../email/send", async () => (await import("../test/fake-email")).fakeEmailModule());

const it = bare.extend("upstream", { auto: true }, fakeProvider);

const json = (res: Response): Promise<unknown> => res.json();
describe("endpoint customization: preview", () => {
  it("previews a draft with a masked credential and one request ID", async ({ upstream }) => {
    const ctx = await endpoint();
    const draft = rules({
      request: {
        headers: [header("set", "X-Request-ID", { source: "id" })],
        body: [
          rule("create", "metadata.requestId", { source: "id" }),
          rule("replace", "missing", "1"),
        ],
      },
    });
    const res = await request(`${ctx.ebase}/transform-preview`, {
      method: "POST",
      as: ctx.owner.as,
      json: { direction: "request", transform: draft },
    });
    expect(res.status).toBe(200);
    const raw = await json(res);
    const view = TransformPreviewSchema.parse(raw);
    expect(view.after.headers["x-request-id"]).toBe(view.requestId);
    expect(view.after.headers["x-gateway-key"]).toBeUndefined();
    expect(view.before.headers["x-gateway-key"]).toBeDefined();
    expect(view.after.headers.authorization).toBe("Bearer ********");
    if (view.after.body === null) throw new Error("Missing preview body");
    expect(JSON.parse(view.after.body)).toHaveProperty("metadata.requestId", view.requestId);
    expect(view.results.body.map((item) => item.status)).toEqual(["applied", "skipped"]);
    expect(JSON.stringify(raw)).not.toContain(upstream.state.access);
    expect(upstream.sent).toEqual([]); // no request went to the origin

    const answer = await readPreview(
      await request(`${ctx.ebase}/transform-preview`, {
        method: "POST",
        as: ctx.owner.as,
        json: {
          direction: "response",
          requestId: view.requestId,
          transform: rules({
            response: { headers: [header("set", "X-Request-ID", { source: "id" })] },
          }),
        },
      }),
    );
    expect(answer.after.headers["x-request-id"]).toBe(view.requestId);
  });
});

describe("endpoint customization: preview validation", () => {
  it("reports invalid draft rules instead of failing, and previews saved rules by default", async () => {
    const ctx = await endpoint();
    const draft = rules({
      request: { headers: [header("set", "Authorization", "x"), header("set", "X-Ok", "1")] },
    });
    const view = await readPreview(
      await request(`${ctx.ebase}/transform-preview`, {
        method: "POST",
        as: ctx.owner.as,
        json: { direction: "request", transform: draft },
      }),
    );
    expect(view.issues).toHaveLength(1);
    expect(view.after.headers["x-ok"]).toBe("1");
    expect(view.results.headers[0]?.status).toBe("skipped");
    await ctx.save(rules({ response: { headers: [header("set", "X-Saved", "yes")] } }));
    const saved = await readPreview(
      await request(`${ctx.ebase}/transform-preview`, {
        method: "POST",
        as: ctx.owner.as,
        json: { direction: "response" },
      }),
    );
    expect(saved.after.headers["x-saved"]).toBe("yes");
  });

  it("is not available to people outside the team", async () => {
    const ctx = await endpoint();
    const other = await endpoint();
    const res = await request(`${ctx.ebase}/transform-preview`, {
      method: "POST",
      as: other.owner.as,
      json: { direction: "request" },
    });
    expect([403, 404]).toContain(res.status);
  });
});
