import type { Connection, OAuthTokenRow } from "../../../db/schema";

/** An endpoint that uses a connection. */
export type ConnectionEndpoint = { id: string; name: string };

/** A connection with its tokens and the endpoints that use it. */
export type ConnectionRecord = {
  connection: Connection;
  token: OAuthTokenRow | null;
  endpoints: ConnectionEndpoint[];
};
