import { describe, expect, it } from "vitest";

import { invitationEmail } from "./templates";

describe("email templates", () => {
  it("escapes team and inviter names in the invitation", () => {
    const email = invitationEmail({
      to: "b@example.com",
      teamName: "<Acme>",
      inviterName: "Ana",
      role: "admin",
      signInUrl: "https://x/sign-in?email=b%40example.com",
    });
    expect(email.subject).toBe("Ana invited you to <Acme>");
    expect(email.html).toContain("&lt;Acme&gt;");
    expect(email.html).not.toContain("<Acme>");
    expect(email.text).toContain("https://x/sign-in?email=b%40example.com");
  });
});
