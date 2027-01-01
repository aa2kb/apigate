import { Socket } from "node:net";

import { env } from "cloudflare:workers";
import { Client } from "pg";

export async function query<T = Record<string, unknown>>(
  text: string,
  params: unknown[] = [],
): Promise<T> {
  const client = new Client({
    stream: () => new Socket(),
    connectionString: env.HYPERDRIVE.connectionString,
  });
  try {
    await client.connect();
    return (await client.query(text, params)).rows[0] as T;
  } finally {
    await client.end();
  }
}
