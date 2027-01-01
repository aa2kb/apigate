import { expect, it } from "vitest";

import { appOrigin } from "./urls";

it("uses the public host when no dedicated app URL is configured", () => {
  const PUBLIC_URL = "https://public.example.org/";
  expect(appOrigin({ PUBLIC_URL })).toBe("https://public.example.org");
  expect(appOrigin({ PUBLIC_URL, APP_URL: "" })).toBe("https://public.example.org");
});

it("uses the separate app host and removes trailing slashes", () => {
  expect(
    appOrigin({ PUBLIC_URL: "https://public.example.org", APP_URL: "https://app.example.org//" }),
  ).toBe("https://app.example.org");
});
