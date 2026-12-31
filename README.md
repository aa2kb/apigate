<a href="https://apigate.dev">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset=".github/assets/flow-dark.svg">
    <img alt="APIGate: requests from an app, the CLI and the API pass through one gateway to three upstream APIs" src=".github/assets/flow-light.svg" width="100%">
  </picture>
</a>

# APIGate

**Give each caller a scoped key, keep upstream credentials at the gateway and see which requests got through.** APIGate is a lightweight API gateway with built-in analytics, a full API and a CLI.

[![Apache 2.0 license](.github/assets/badge-license.svg)](LICENSE)
[![TypeScript](.github/assets/badge-typescript.svg)](backend/)
[![API reference](.github/assets/badge-api.svg)](https://apigate.dev/docs/api-reference)
[![CLI reference](.github/assets/badge-cli.svg)](https://apigate.dev/docs/cli/commands/)
[![Runs on Cloudflare](.github/assets/badge-cloudflare.svg)](https://apigate.dev/docs/guides/self-hosting)

[Website](https://apigate.dev) · [Docs](https://apigate.dev/docs) · [CLI reference](https://apigate.dev/docs/cli/commands/) · [API reference](https://apigate.dev/docs/api-reference) · [Console](https://app.apigate.dev)

## Demo

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset=".github/assets/inventory.png">
  <img alt="The CLI gets a 200 for item 42, revokes the reader key and gets a 401. Only the first request reaches inventory." src=".github/assets/inventory.gif" width="100%">
</picture>

Recorded with [VHS](https://github.com/charmbracelet/vhs) from [`.github/assets/inventory.tape`](.github/assets/inventory.tape).

## Features

- **Endpoints.** Add the URL of an API once and call it through one gateway address. Set a rate limit and timeout per endpoint, restrict allowed origins and log requests. [Guide](https://apigate.dev/docs/guides/endpoints/)
- **Gateway keys.** Give each caller a key scoped to one endpoint, with an optional expiry date. Revoke a lost key and the next request returns 401, without interrupting other callers. [Guide](https://apigate.dev/docs/guides/gateway-keys/)
- **OAuth connections.** Share one provider connection across endpoints. APIGate adds the provider token as it forwards each call, so callers keep the same URL and never see a refresh token. [Guide](https://apigate.dev/docs/guides/authentication/)
- **Request and response rules.** Change headers or body fields on the way through. The local demo adds `x-region: west` and forwards `/items/42` as `/v1/items/42`. [Guide](https://apigate.dev/docs/guides/customize-requests/)
- **Traffic analytics and logs.** Switch between request volume, errors and average latency to see when failures started, then filter the request log by endpoint, method or status. [CLI reference](https://apigate.dev/docs/cli/commands/analytics/)
- **Path groups.** Fold paths that differ only by an ID into one route, so a slow route does not hide among thousands of item rows. Preview a rule against recent requests before you save it. [Guide](https://apigate.dev/docs/guides/path-groups/)
- **User profiles.** Map verified identifiers from a trusted service to user profiles and see who used an endpoint. Access decisions stay separate from analytics. [Guide](https://apigate.dev/docs/guides/users/)
- **Multiple gateways.** Assign partner and internal endpoints and keys to different gateways on the same team, and compare their traffic on the dashboard. [Guide](https://apigate.dev/docs/guides/multiple-gateways/)
- **Custom domains.** Point your own hostname at a gateway, and check its DNS and certificate status before you switch clients. [Guide](https://apigate.dev/docs/guides/domains/)
- **Workspace settings.** Check a gateway address before changing it, set a logo and colours, and see the creators and viewers of a batch of resources. [CLI reference](https://apigate.dev/docs/cli/commands/branding/)
- **Teams and roles.** Invite people to a team and give each one a role that limits what they and their tokens can do. [Guide](https://apigate.dev/docs/guides/teams-and-roles/)

## Get started

You need Node 24 or newer. To use the hosted service, create an API token in the console under **Profile**, then **API tokens**. To try APIGate without an account, run the local demo.

### CLI

```sh
curl -fsSL https://apigate.dev/cli/install.sh | sh
apigate login --token apt_YOUR_TOKEN   # saves the token for your user only
apigate teams list                     # shows the teams you can manage
```

To see a request pass and then fail with no account, run the local demo. It needs pnpm 12.29.0 and Node 24.22.x or 26.12 or newer. Install PostgreSQL 16 or newer with the server tools on your PATH. Tests and the demo start a disposable local cluster using `pg_config`. To use your own local server, set `TEST_POSTGRES_URL` to a loopback URL with permission to create a temporary database.

```sh
git clone https://github.com/aa2kb/apigate.git
cd apigate
pnpm install --frozen-lockfile
pnpm demo
```

```text
GET /items/42    200 OK            upstream 1
Access revoked   Test reader
GET /items/42    401 Unauthorized  upstream 1
```

The demo signs in with a temporary identity and creates a reader key for one inventory endpoint. The upstream count stays at 1 because the gateway rejects the revoked key before it forwards the second request.

### API

```sh
curl -fsS https://apigate.dev/api/teams \
  -H "Authorization: Bearer $APIGATE_TOKEN"
```

## How it works

```mermaid
flowchart LR
  caller["Caller with a gateway key"] --> gateway["APIGate gateway"]
  gateway --> upstream["Upstream API"]
  gateway --> analytics["Analytics and logs"]
```

The gateway checks the key, applies the endpoint rules and forwards the request. A revoked key is rejected before the upstream sees anything. Every request is counted for analytics.

## Self-hosting

APIGate runs on Cloudflare. A deployment needs:

| Piece | Used for |
| --- | --- |
| Workers | The gateway, the management API and the proxy |
| PostgreSQL via Hyperdrive | Teams, endpoints, keys and settings |
| Workers KV and Queues | Gateway snapshots and asynchronous usage events |
| Durable Objects | Storing provider tokens for OAuth connections |
| Analytics Engine | Request counts and latency |
| R2 | Profile pictures |
| Email | Invitations |

Bind only the Backend to PostgreSQL using `HYPERDRIVE`, with query caching disabled. Use a direct database URL on port 5432 with `sslmode=verify-full` for the release job. Pass it as `POSTGRES_MIGRATION_URL` to `pnpm --dir backend run db:migrate` before deploying. The new migration history lives in `backend/db/postgres`. These migrations create a fresh schema and do not copy data from an existing SQLite installation. Back up existing databases before upgrading.

You also need an identity provider (Clerk), encryption keys and DNS for your domains.

The compiled console is in [`frontend/`](frontend/), published by every production release: serve those files as they are, under the [console terms](NOTICE). Follow the [self-hosting guide](https://apigate.dev/docs/guides/self-hosting) for bindings, secrets, variables and the reverse proxy.

## Documentation

| Guide | What you find |
| --- | --- |
| [Docs](https://apigate.dev/docs) | Getting started, setup, guides and troubleshooting |
| [CLI reference](https://apigate.dev/docs/cli/commands/) | Every command and flag, with examples |
| [API reference](https://apigate.dev/docs/api-reference) | Every endpoint, with a matching CLI example |

## Contributing

Bug reports, ideas and fixes are welcome. Read [CONTRIBUTING.md](.github/CONTRIBUTING.md) to get set up, and follow our [Code of Conduct](.github/CODE_OF_CONDUCT.md). For help, see [SUPPORT.md](.github/SUPPORT.md). Report vulnerabilities privately as described in [SECURITY.md](.github/SECURITY.md).

## License

[Apache 2.0](LICENSE). Third-party notices and the console terms are in [NOTICE](NOTICE).
