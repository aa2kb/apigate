/**
 * The existing IntegrationToken Durable Object (worker/gateway/integration-token.ts), exported through Void.
 * Binding INTEGRATION_TOKEN and class name IntegrationToken must stay unchanged: they hold the live token state.
 */
import { defineDurableObject } from "void/durable";

import { IntegrationToken as IntegrationTokenObject } from "../worker/gateway/integration-token";

export const IntegrationToken = defineDurableObject({
  name: "integration-token",
  class: IntegrationTokenObject,
});
export default IntegrationToken;
