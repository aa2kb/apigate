import { describe, expect, it } from "vitest";

import { customHostnameProblem } from "./custom-hostname-problem";
import { hostOf } from "./host-of";
import { hostOrigin } from "./host-origin";
import { hostRouterUrl } from "./host-router-url";
import { normalizeHostname } from "./hostnames";
import { slugFromHost } from "./slug-from-host";

const BLOCKED = ["apigate.dev", "edge.apigate.dev"];

describe("hostnames", () => {
  it("normalizes pasted URLs to a hostname", () => {
    expect(normalizeHostname(" https://API.Acme.com/v1?x ")).toBe("api.acme.com");
    expect(normalizeHostname("api.acme.com.")).toBe("api.acme.com");
    expect(normalizeHostname("api.acme.com:8443")).toBe("api.acme.com");
    expect(hostOf("http://Acme.localhost:5188/x")).toBe("acme.localhost");
  });

  it("reads the team label of a team domain", () => {
    expect(slugFromHost("k3j9x2ab.edge.apigate.dev", "edge.apigate.dev")).toBe("k3j9x2ab");
    expect(slugFromHost("a.b.edge.apigate.dev", "edge.apigate.dev")).toBeNull();
    expect(slugFromHost("edge.apigate.dev", "edge.apigate.dev")).toBeNull();
    expect(slugFromHost("api.acme.com", "edge.apigate.dev")).toBeNull();
    expect(slugFromHost("acme.localhost", "localhost")).toBe("acme");
  });

  it("accepts subdomains of other domains only", () => {
    expect(customHostnameProblem("api.acme.com", BLOCKED)).toBeNull();
    expect(customHostnameProblem("api.acme.co.uk", BLOCKED)).toBeNull();
    expect(customHostnameProblem("acme.com", BLOCKED)).toMatch(/subdomain/);
    expect(customHostnameProblem("*.acme.com", BLOCKED)).toMatch(/Wildcard/);
    expect(customHostnameProblem("10.0.0.1", BLOCKED)).toMatch(/IP address/);
    expect(customHostnameProblem("bad_host.acme.com", BLOCKED)).toMatch(/such as/);
    expect(customHostnameProblem("x.edge.apigate.dev", BLOCKED)).toBe(
      "Domains on apigate.dev can't be added",
    );
    expect(customHostnameProblem("", BLOCKED)).toMatch(/such as/);
  });

  it("builds team gateway URLs with the public URL's scheme and port", () => {
    expect(hostOrigin("https://apigate.dev", "acme.edge.apigate.dev")).toBe(
      "https://acme.edge.apigate.dev",
    );
    expect(hostOrigin("http://127.0.0.1:5188/", "acme.localhost")).toBe(
      "http://acme.localhost:5188",
    );
    expect(hostRouterUrl("https://api.acme.com", "in_1")).toBe(
      "https://api.acme.com/in_1/api/router",
    );
  });
});
