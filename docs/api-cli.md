# API and CLI

[OpenAPI JSON](../worker/openapi.snapshot.json) is the reference for request schemas, response codes, and all 82 operations. With a running server, fetch `GET /api/openapi.json`. Each operation includes its CLI command and a shell sample. [CLI configuration](../docs-site/release/cli/configuration.mdx) explains server, token and team selection. The build generates the complete command pages from the same contract.

### Example for your own running test service

For a credential-free example use `pnpm demo` instead. On your configured service create a personal token under Profile. Set `APIGATE_URL` to the server origin and supply the token through standard input from a secret manager. Remote servers require HTTPS. Credentials saved for a different origin are not reused automatically.

```sh
export APIGATE_URL=https://gateway.example.test
apigate() { node public/cli/apigate.mjs "$@"; }
apigate login --stdin
apigate teams list
apigate gateways list --team "$TEAM_ID"
apigate integrations list --team "$TEAM_ID"
```

Replace the example origin and set `TEAM_ID` from the team list. The last command corresponds to `GET /api/teams/{teamId}/integrations` with a personal bearer token. The API calls an endpoint an integration. A team role limits what a token can do.

### Route one request

A team administrator creates an endpoint, chooses its upstream and issues a gateway key scoped to that endpoint. Save the returned key once. Use the gateway key as a bearer credential on `/{teamId}/{integrationId}/api/router/items/42`. The personal API token belongs only on the management API. The demo shows how to create and revoke a scoped key via `keys create` and `keys delete`. Revocation should return HTTP 401 on the next call. Keep keys out of logs, screenshots and shell history.

See [authentication](../docs-site/release/cli/authentication.mdx), [exit codes](../docs-site/release/cli/exit-codes.mdx) and the [CLI implementation](../cli).
