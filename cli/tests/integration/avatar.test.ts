import { expect, it, vi } from "vitest";

import { cliShapes } from "../../../backend/worker/test/cli-shapes";
import { request } from "../../../backend/worker/test/request";
import { signIn } from "../../../backend/worker/test/sign-in";
import { assetPart } from "../asset-part";
import { newToken } from "../new-token";
import { TestCli } from "../test-cli";

vi.mock("../../../backend/worker/email/send", async () =>
  (await import("../../../backend/worker/test/fake-email")).fakeEmailModule(),
);

const PHOTO = new Uint8Array([
  0x52, 0x49, 0x46, 0x46, 4, 0, 0, 0, 0x57, 0x45, 0x42, 0x50, 1, 2, 3, 4,
]);

it("uploads and downloads a profile photo and reads public endpoints without a token", async () => {
  const di = await signIn("cli-di@example.com", "Di", "Vu");
  await request("/api/onboarding", { method: "POST", as: di.as });
  const cli = new TestCli({
    env: { APIGATE_TOKEN: await newToken(di.as) },
    files: { "./me.webp": PHOTO },
  });
  const uploaded = await cli.run("me", "avatar", "set", "--file", "./me.webp");
  const { imageUrl } = uploaded.read(cliShapes.avatar);
  expect(imageUrl).toMatch(/^\/api\/avatars\//);
  const visitor = new TestCli();
  const health = await visitor.run("health");
  expect(health.json()).toEqual({ status: "ok", database: true });
  const names = [assetPart(imageUrl, "owner"), assetPart(imageUrl, "file")];
  const saved = await visitor.run("me", "avatar", "get", ...names, "--out", "./got.webp");
  expect(saved.out).toBe("Saved ./got.webp\n");
  expect(cli.written).toEqual({});
  expect(visitor.written["./got.webp"]).toEqual(PHOTO);
  const removed = await cli.run("me", "avatar", "delete");
  expect(removed.json()).toEqual({ ok: true });
});
