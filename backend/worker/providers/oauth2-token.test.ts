import { expect, it } from "vitest";

import { postTokenForm } from "./oauth2-token";

function tokenReply(text: string, status = 200): ReturnType<typeof postTokenForm> {
  const reply = (): Promise<Response> => Promise.resolve(new Response(text, { status }));
  return postTokenForm({ url: "https://example.test/token", form: {}, headers: {} }, reply);
}

it("accepts string expiry and supplies defaults for omitted token fields", async () => {
  const body = { access_token: "fixture", expires_in: "90" };
  expect(await tokenReply(JSON.stringify(body))).toEqual({
    accessToken: "fixture",
    expiresIn: 90,
    tokenType: "Bearer",
    refreshToken: null,
  });
});

it("preserves the HTTP status for malformed JSON and null", async () => {
  for (const text of ["{", "null", ""]) {
    await expect(tokenReply(text, 201)).rejects.toMatchObject({
      status: 201,
      detail: "Token response was not JSON",
    });
  }
});

it("distinguishes JSON without an access token from an unreadable response", async () => {
  for (const text of ["false", "3", '"text"', "[]", "{}", '{"access_token":0}']) {
    await expect(tokenReply(text, 201)).rejects.toMatchObject({
      status: 200,
      detail: "No access_token in response",
    });
  }
});

it("keeps provider error precedence and the existing description limit", async () => {
  const body = { message: "last", error: "second", error_description: "first" };
  const cases = [
    { text: JSON.stringify(body), detail: "first" },
    { text: '{"error":"second","message":"last"}', detail: "second" },
    { text: '{"message":"last"}', detail: "last" },
    { text: "false", detail: "error" },
    { text: "null", detail: "null" },
    { text: "", detail: "error" },
    { text: "x".repeat(201), detail: "x".repeat(200) },
  ];
  for (const { text, detail } of cases) {
    await expect(tokenReply(text, 400)).rejects.toMatchObject({ status: 400, detail });
  }
});
