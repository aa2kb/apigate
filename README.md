<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/assets/flow-dark.svg">
  <img src=".github/assets/flow-light.svg" width="100%" alt="APIGate routes requests from three callers through a gateway to their upstream APIs.">
</picture>

# APIGate

[APIGate](https://apigate.dev/) is a lightweight API gateway with built-in analytics. Route traffic through one URL, decide who can call each API and trace failed requests.

[![Apache 2.0](.github/assets/apache.svg)](LICENSE)
[![TypeScript](.github/assets/typescript.svg)](worker)
[![82 commands](.github/assets/82.svg)](docs/api-cli.md)

**[Feature tour](#feature-tour) · [Quickstart](#quickstart) · [Self-hosting](#self-hosting) · [Docs](https://apigate.dev/docs/) · [API](https://apigate.dev/docs/api-reference/) · [CLI](https://apigate.dev/docs/cli/commands/)**

## Feature tour

### Limit a gateway key to one API

A warehouse scanner needs stock counts. It should never read orders. In **Gateway keys**, create a key for the scanner and choose **Only Inventory API**. Give a loaner device an expiry date, or revoke a lost scanner’s key without interrupting the reporting service.

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="https://apigate.dev/tour/scope.png">
  <img src="https://apigate.dev/tour/scope.gif" width="100%" alt="APIGate console with sample data. From the dashboard, open Endpoints and Gateway keys, then choose Only Inventory API for the warehouse scanner.">
</picture>

[View still](https://apigate.dev/tour/scope.png) · [Explore gateway keys](https://apigate.dev/product/gateway-keys#example) · [Run the revocation demo](#quickstart)

### Route requests and handle OAuth

The reporting service has its own key. It calls `GET /orders` through the gateway. When the destination requires OAuth, APIGate adds the provider token as it forwards the call. The reporting service keeps the same URL and never needs the provider’s refresh token.

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="https://apigate.dev/tour/routes.png">
  <img src="https://apigate.dev/tour/routes.gif" width="100%" alt="The Orders API changes from public to OAuth. The caller still sends GET /orders with its gateway key.">
</picture>

[View still](https://apigate.dev/tour/routes.png) · [Switch routes in the live example](https://apigate.dev/product/endpoints#example) · [Share an OAuth connection](https://apigate.dev/product/oauth-connections#example)

You can also set a rate limit and timeout per endpoint, restrict allowed origins, and change headers or body fields. The [local demo](#quickstart) adds `x-region: west` and forwards `/items/42` as `/v1/items/42`.

### Find a failed request in the logs

Switch between request volume, errors and average latency to see when failures started. With request logging enabled, filter by endpoint, method or status. In the example, the Orders API returned **502** after **310 ms** at 15:42.

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="https://apigate.dev/tour/traffic.png">
  <img src="https://apigate.dev/tour/traffic.gif" width="100%" alt="Orders API example showing requests, errors and average latency. The open log shows GET /orders returned 502 after 310 ms.">
</picture>

[View still](https://apigate.dev/tour/traffic.png) · [Inspect the interactive chart](https://apigate.dev/product/logs-and-activity#example) · [Try the CLI filters](#group-requests-by-route)

### Group requests by route

![A preview of GET /items/{id} groups /items/42 and /items/73. The separate /status request stays outside the group.](.github/assets/groups.svg)

If every item ID gets its own row, it’s easy to miss a slow route. Preview `GET /items/{id}` and save the rule to see all item requests together. Clients keep their existing URLs.

<details>
<summary>Try the log filter and group preview on your own server</summary>

Build the CLI with `pnpm run build`. [Sign in to your server](docs-site/release/cli/authentication.mdx) and set `APIGATE_TEAM` to the team ID from `teams list`. These commands need a running service with traffic. The local demo exits after the test.

```sh
node public/cli/apigate.mjs \
  analytics logs \
  --method GET \
  --status 4xx --limit 10
```

Now test a rule against recent requests. This preview saves nothing.

```sh
node public/cli/apigate.mjs \
  groups preview \
  --method GET \
  --pattern '/items/{id}'
```

For example, `/items/42` and `/items/73` match. A health check at `/status` stays separate. Inspect the matches and overlaps before you create a group.

</details>

[Logs and activity](https://apigate.dev/product/logs-and-activity) · [Path groups](docs-site/release/guides/path-groups.mdx) · [Identify callers](docs-site/release/guides/users.mdx)

### Separate traffic and manage access

- **Run multiple gateways.** Assign partner and internal endpoints and keys to [different gateways](https://apigate.dev/docs/guides/multiple-gateways/) on the same team. Filter the dashboard to compare their traffic.
- **Use your own hostname.** Point a [custom domain](https://apigate.dev/product/custom-domains) at a gateway and check its DNS and certificate status before switching clients.
- **See who used an endpoint.** Map verified identifiers from a trusted service to [user profiles](docs-site/release/guides/users.mdx). Keep access decisions separate from analytics.
- **Automate changes.** Manage endpoints, keys and team access through the [API and CLI](docs/api-cli.md). Use a personal token for management and gateway keys for traffic.

## Quickstart

Try a local inventory API with Node.js 24.22.x or 26.12+ and pnpm 12.29.0. You can run the demo without an account, API key or cloud deployment.

```sh
repo=aa2kb/apigate
git clone \
  https://github.com/$repo
cd apigate
pnpm i --frozen-lockfile
pnpm demo
```

The demo reads item 42, revokes the reader’s key and repeats the request. **Inventory receives just one request.** The gateway rejects the second call with a 401.

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset=".github/assets/inventory.png">
  <img src=".github/assets/inventory.gif" width="100%" alt="Terminal recording of the local CLI demo. The first GET succeeds with 200. After revocation the same request returns 401. Inventory receives one call.">
</picture>

[Static recording](.github/assets/inventory.png) · [VHS script](.github/assets/inventory.tape) · [Runnable test](worker/cli/cli.test.ts)

<details>
<summary>Check the output and see what runs locally</summary>

1. `GET /items/42` returns **200 OK**. Inventory has received one call.
2. The CLI revokes the **Test reader** key.
3. The next request returns **401 Unauthorized**. Inventory’s count stays at one.

The CLI, API, gateway and database migrations run locally. The identity issuer, email and inventory service are simulated. The test expects a stock count of seven and checks that inventory receives the region header without the reader key. The temporary database disappears when the process exits.

</details>

## Self-hosting

- **Open source.** The Apache-2.0 source includes the [gateway](worker/gateway), [management API](worker/openapi.snapshot.json), [CLI](cli), docs renderer and [example guides](docs-site/release/guides).
- **Compiled console.** Each release includes a prebuilt [operator app](console) under the [console terms](NOTICE.md). Serve the complete folder with its notices, set your Clerk details in `config.json` and route `/api/*` to your management server. The editable console, landing page and hosted guide sources are maintained separately.
- **Hosted service.** [APIGate](https://apigate.dev/) runs the infrastructure for you. To run your own deployment, provide your own Worker bindings, database, storage, identity provider, encryption keys, email, DNS and analytics.

**[Set up the console and reverse proxy](docs/console.md)** · [Local Worker configuration](worker/wrangler.local.jsonc) · [Example domain reservations](worker/lib/zone.json)

<details>
<summary>Build the server, CLI and docs from source</summary>

After the quickstart install, run these checks from the repository root.

```sh
pnpm run check:public
pnpm run lint
pnpm test
pnpm run build
node public/cli/apigate.mjs \
  --version
```

The build writes the Worker bundles to `dist/`, the CLI to `public/cli/` and the static guides and reference to `public/docs/`. The version command works offline. Command help reads the selected server’s OpenAPI document. The sample configuration simulates domain verification.

</details>

[Contributing](CONTRIBUTING.md) · [Report a security issue](SECURITY.md) · [License](LICENSE) · [Notices](NOTICE.md) · [Logo SVG](docs-site/public/apigate.svg) · [Back to top](#apigate)
