<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/assets/flow-dark.svg">
  <img src=".github/assets/flow-light.svg" width="100%" alt="APIGate routes client requests through one gateway to multiple upstream APIs.">
</picture>

# APIGate

Give each caller a scoped key, keep upstream credentials at the gateway and see which requests got through.

[![Apache 2.0](.github/assets/apache.svg)](LICENSE)
[![TypeScript](.github/assets/typescript.svg)](worker)
[![82 commands](.github/assets/82.svg)](docs/api-cli.md)

[Logo SVG](docs-site/public/apigate.svg) · [Website](https://apigate.dev) · [Guides](https://apigate.dev/docs/) · [API reference](https://apigate.dev/docs/api-reference/) · [CLI commands](https://apigate.dev/docs/cli/commands/)

## One key, two requests

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset=".github/assets/inventory.png">
  <img src=".github/assets/inventory.gif" width="100%" alt="The CLI gets a 200 for item 42, revokes the reader key and gets a 401. Only the first request reaches inventory.">
</picture>

[Static transcript image](.github/assets/inventory.png) · [VHS recording script](.github/assets/inventory.tape) · [Test scenario](worker/cli/cli.test.ts)

## Run it locally

Use Node 24.22.x or 26.12+ and pnpm 12.29.0. No account or API key required.

```sh
git clone https://github.com/aa2kb/apigate.git
cd apigate
pnpm install --frozen-lockfile
pnpm demo
```

The demo signs in with a temporary identity and creates a reader key for a single inventory endpoint. It runs the CLI, gateway, API and database migrations locally. The upstream, email and identity issuer are simulated.

```text
GET /items/42    200 OK            upstream 1
Access revoked   Test reader
GET /items/42    401 Unauthorized  upstream 1
```

Notice the last number stays at one. The gateway rejects the revoked key before forwarding the second request.

## Self-host the console

[Set up the console](docs/console.md) with your API and Clerk instance. Each successful hosted release publishes the compiled web app to `console/`. Serve that folder at the root of your own origin. Configure `config.json` at runtime and route `/api/*` to your gateway management server.

## What you can build

| Goal | Where to start |
| --- | --- |
| Route requests and customize headers or bodies | [Gateway](worker/gateway) |
| Scope access and refresh OAuth credentials | [API and CLI examples](docs/api-cli.md) |
| Identify callers, group routes and measure traffic | [Guides](docs-site/release/guides) |
| Automate team and endpoint management | [OpenAPI contract](worker/openapi.snapshot.json) and [CLI](cli) |

## Build and verify

```sh
pnpm run check:public
pnpm run lint
pnpm test
pnpm run build
node public/cli/apigate.mjs --version
```

The build creates server and proxy Worker bundles in `dist/`, a Node CLI in `public/cli/` and static guides, CLI reference and Scalar API reference under `public/docs/`. CLI help reads the selected server's OpenAPI document. Use `--version` offline. After building, record the example with `vhs .github/assets/inventory.tape`.

The demo is temporary. To operate a service, provision your own Worker bindings, database, identity provider, encryption keys, storage, email, DNS and analytics. Review [the local configuration](worker/wrangler.local.jsonc) and extend [the example domain reservations](worker/lib/zone.json) before serving traffic. These samples simulate domain verification. Console source, the landing site and hosted guide sources are maintained separately.

[Contributing](CONTRIBUTING.md) · [Security](SECURITY.md) · [License](LICENSE) · [Third-party notices](NOTICE.md)
