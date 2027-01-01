import type { TestProvider } from "../../test/fake-provider";

/** Select API requests without OAuth token exchanges. */
export const apiCalls = (upstream: TestProvider): TestProvider["state"]["calls"] =>
  upstream.state.calls.filter((c) => c.url.startsWith("https://api.acme.test"));
