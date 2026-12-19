/** Gateway entry point for team domains and custom domains. */
import type { Bindings } from "../types";
import { createProxyApp } from "./app";

const app = createProxyApp();

export default { fetch: app.fetch } satisfies ExportedHandler<Bindings>;
