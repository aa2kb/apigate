import type { OpenAPIHono } from "@hono/zod-openapi";

import { authorizeConnection } from "../handlers/connections/authorize-connection";
import { createConnection } from "../handlers/connections/create-connection";
import { deleteConnection } from "../handlers/connections/delete-connection";
import { disconnectConnection } from "../handlers/connections/disconnect-connection";
import { getConnectionRecord } from "../handlers/connections/get-connection-record";
import { getSignInStatus } from "../handlers/connections/get-sign-in-status";
import { listConnections } from "../handlers/connections/list-connections";
import { refreshConnection } from "../handlers/connections/refresh-connection";
import { testConnection } from "../handlers/connections/test-connection";
import { updateConnection } from "../handlers/connections/update-connection";
import * as integrations from "../handlers/integrations";
import type { AppEnv } from "../types";
import * as connectionsRoutes from "./connections";
import * as integrationsRoutes from "./integrations";

/** Registers the integration routes in request matching order. */
export function mountIntegrationRoutes(app: OpenAPIHono<AppEnv>): void {
  app.openapi(integrationsRoutes.listProviders, integrations.listProviders);
  app.openapi(integrationsRoutes.listIntegrations, integrations.listIntegrations);
  app.openapi(integrationsRoutes.createIntegration, integrations.createIntegration);
  app.openapi(integrationsRoutes.getIntegration, integrations.getIntegration);
  app.openapi(integrationsRoutes.integrationAnalytics, integrations.integrationAnalytics);
  app.openapi(integrationsRoutes.updateIntegration, integrations.updateIntegration);
  app.openapi(integrationsRoutes.previewTransform, integrations.previewTransform);
  app.openapi(integrationsRoutes.deleteIntegration, integrations.deleteIntegration);
  app.openapi(connectionsRoutes.listConnections, listConnections);
  app.openapi(connectionsRoutes.createConnection, createConnection);
  app.openapi(connectionsRoutes.getConnectionRecord, getConnectionRecord);
  app.openapi(connectionsRoutes.updateConnection, updateConnection);
  app.openapi(connectionsRoutes.deleteConnection, deleteConnection);
  app.openapi(connectionsRoutes.authorizeConnection, authorizeConnection);
  app.openapi(connectionsRoutes.getSignInStatus, getSignInStatus);
  app.openapi(connectionsRoutes.testConnection, testConnection);
  app.openapi(connectionsRoutes.refreshConnection, refreshConnection);
  app.openapi(connectionsRoutes.disconnectConnection, disconnectConnection);
}
