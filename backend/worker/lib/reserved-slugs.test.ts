import { describe, expect, it } from "vitest";

import { isReservedSlug, RESERVED_SLUGS } from "./reserved-slugs";
import { slugProblem } from "./slug-problem";
import usernames from "./username-blocklist.json";

describe("reserved team domain labels", () => {
  it("is a list of valid labels", () => {
    expect(RESERVED_SLUGS.size).toBeGreaterThan(540);
    expect(usernames.length).toBeGreaterThanOrEqual(542);
    for (const name of usernames) expect(isReservedSlug(name.toUpperCase()), name).toBe(true);
    for (const slug of RESERVED_SLUGS) expect(slug).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
  });

  it("blocks our hosts, brands, auth, billing and legal names", () => {
    for (const slug of [
      "www",
      "edge",
      "mail",
      "api",
      "admin",
      "login",
      "oauth",
      "billing",
      "privacy",
      "stripe",
      "okta",
      "localhost",
      "webhooks",
      "healthz",
    ]) {
      expect(isReservedSlug(slug), slug).toBe(true);
    }
  });
});

describe("infrastructure and brand matching", () => {
  it("blocks numbered infrastructure names and brand look-alikes", () => {
    for (const slug of [
      "v1",
      "v12",
      "api2",
      "ns3",
      "mx-10",
      "smtp1",
      "node-2",
      "apigate-support",
      "my-apigate",
      "cloudflare-dns",
      "paypal-login",
      "officialteam",
      "xN--example",
      "AP1-g4te",
      "Go0gle",
      "vv-agenticId",
      "worker-20",
      "proxy07",
      "PAYPA1-bank",
    ]) {
      expect(isReservedSlug(slug), slug).toBe(true);
    }
  });

  it("leaves ordinary team names free", () => {
    for (const slug of [
      "initech",
      "acme-prod",
      "k3j9x2ab",
      "cdcfbe3e",
      "northwind",
      "globex-eu",
      "team-42",
    ]) {
      expect(isReservedSlug(slug), slug).toBe(false);
      expect(slugProblem(slug), slug).toBeNull();
    }
  });
});
