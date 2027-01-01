import { describe, expect, it, vi } from "vitest";

import { AvatarSchema, MeSchema } from "../../schemas";
import { readReply } from "../../test/read-reply";
import { request } from "../../test/request";
import { signIn } from "../../test/sign-in";
import { uniqueEmail } from "../../test/unique-email";

vi.mock("../../email/send", async () => (await import("../../test/fake-email")).fakeEmailModule());

const person = (first = "Pia"): ReturnType<typeof signIn> =>
  signIn(uniqueEmail(first.toLowerCase()), first, "Lang");

const WEBP = new Uint8Array([
  0x52, 0x49, 0x46, 0x46, 4, 0, 0, 0, 0x57, 0x45, 0x42, 0x50, 1, 2, 3, 4,
]);
const PNG = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 9, 9]);

const upload = (as: string, body: Uint8Array): Promise<Response> =>
  request("/api/me/avatar", { method: "PUT", as, body, headers: { "content-type": "image/webp" } });
const me = async (as: string): Promise<ReturnType<typeof MeSchema.parse>["user"]> =>
  (await readReply(await request("/api/me", { as }), MeSchema)).user;

describe("profile photo", () => {
  it("uploads, serves (public, immutable) and replaces the photo", async () => {
    const pia = await person();
    const first = await readReply(await upload(pia.as, WEBP), AvatarSchema);
    expect(first.imageUrl).toMatch(/^\/api\/avatars\/us_[0-9a-z]{16}\/[0-9a-z]{16}\.webp$/);
    expect((await me(pia.as)).imageUrl).toBe(first.imageUrl);

    const served = await request(first.imageUrl);
    expect(served.status).toBe(200);
    expect(served.headers.get("content-type")).toBe("image/webp");
    expect(served.headers.get("cache-control")).toContain("immutable");
    expect(new Uint8Array(await served.arrayBuffer())).toEqual(WEBP);

    const second = await readReply(await upload(pia.as, PNG), AvatarSchema);
    expect(second.imageUrl).toMatch(/\.png$/);
    expect((await request(first.imageUrl)).status).toBe(404);
  });

  it("removes the photo", async () => {
    const pia = await person();
    const { imageUrl } = await readReply(await upload(pia.as, WEBP), AvatarSchema);
    expect((await request("/api/me/avatar", { method: "DELETE", as: pia.as })).status).toBe(200);
    expect((await me(pia.as)).imageUrl).toBeNull();
    expect((await request(imageUrl)).status).toBe(404);
  });

  it("refuses non-images, oversize files and anonymous uploads", async () => {
    const pia = await person();
    expect((await upload(pia.as, new TextEncoder().encode("<svg onload=alert(1)>"))).status).toBe(
      400,
    );
    const big = new Uint8Array(600 * 1024);
    big.set(PNG);
    expect((await upload(pia.as, big)).status).toBe(400);
    expect((await request("/api/me/avatar", { method: "PUT", body: WEBP })).status).toBe(401);
    expect((await request("/api/avatars/us_x/../../secret")).status).toBe(404);
  });
});
