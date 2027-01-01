# Contributing to APIGate

Thanks for helping make APIGate better. This page explains how to report problems, suggest changes and work on the code.

## Ways to help

| You want to | Do this |
| --- | --- |
| Report a bug | Open a [bug report](https://github.com/aa2kb/apigate/issues/new?template=1-bug.yml) |
| Suggest a feature | Open a [feature request](https://github.com/aa2kb/apigate/issues/new?template=2-feature.yml) |
| Ask a question | Read [SUPPORT.md](SUPPORT.md) first, then open a [question](https://github.com/aa2kb/apigate/issues/new?template=3-question.yml) |
| Fix the docs | Open a [docs issue](https://github.com/aa2kb/apigate/issues/new?template=4-docs.yml) or a pull request |
| Report a vulnerability | Follow [SECURITY.md](SECURITY.md), never a public issue |

Search [existing issues](https://github.com/aa2kb/apigate/issues?q=is%3Aissue) first. If yours is already there, add your details to it.

## How pull requests are handled

We welcome pull requests and read every one. To keep the project's history under a single maintainer account, we do not merge outside pull requests directly. When a change fits, a maintainer carries it over in their own pull request, credits you by name in its description and links back to yours. Your work ships; your pull request closes with a thank-you.

Before you start on something large, open an issue so we can agree on the approach.

## Set up

You need Node 24.22.x or 26.12 or newer and pnpm 12.29.0. No account or API key is needed.

```sh
git clone https://github.com/aa2kb/apigate.git
cd apigate
pnpm install --frozen-lockfile
pnpm demo
```

The demo signs in with a temporary identity, creates a reader key for one inventory endpoint and revokes it. It runs the CLI, gateway, API and database migrations locally. The upstream, email and identity issuer are simulated.

## Repository layout

| Path | What it holds |
| --- | --- |
| `backend/` | The gateway and management API (`backend/worker/`), scheduled jobs, token storage and request middleware; the database schema and migrations in `backend/db/` |
| `frontend/` | The compiled console, written by each production release, never edited by hand |
| `cli/` | The `apigate` command-line tool: `src/` and its build script |
| `docs/` | The docs site; pages in `docs/content/`, the OpenAPI snapshot in `docs/openapi/`, and Markdown notes in `docs/reference/` ([API and CLI](../docs/reference/api-cli.md), [console setup](../docs/reference/console.md), [database schema](../docs/reference/database-schema.md)) |
| `scripts/` | Repo-wide tools: build, demo, root check and public-file check |
| `.github/` | Issue forms, README assets and these community files |

## Project checks

Run `./scripts/check.sh` locally for the complete sequence, including the dependency audit and demo.

Run all of these before you open a pull request:

```sh
pnpm run check:public
pnpm run lint
pnpm test
pnpm run build
node backend/public/cli/apigate.mjs --version
```

The build creates the server and proxy Worker bundles in `dist/`, a Node CLI in `backend/public/cli/` and the static guides, CLI reference and API reference under `backend/public/docs/`. CLI help reads the selected server's OpenAPI document. Use `--version` offline.

`pnpm run check:public` keeps commercial interface code, icons, templates and generated builds out of this repository. When you add or change a file, review the staged diff and its licenses, run `python3 scripts/check-public.py --record-review` and stage `.github/reviewed.sha256` with the change. Changes to the public file inventory need maintainer review. The demo recording is made with VHS: `vhs .github/assets/inventory.tape`.

## Pull request guidelines

- One topic per pull request, with a title in the imperative: `Add a timeout flag to sites publish`.
- Fill in the pull request template.
- Add or update tests for behavior changes.
- Keep the API and the CLI in step: every operation and option exists in both. Keep the OpenAPI contract, CLI flags, role checks and examples aligned.
- Update the docs in the same pull request.
- Use synthetic data and local services only. Never commit keys, tokens, credentials or private data.
- Describe compatibility, and explain any migration or rollback.
- Include third-party notices for anything you add.
- Contribute only work you have the right to submit under the [Apache 2.0 license](../LICENSE).

## Code of conduct

Everyone taking part follows our [Code of Conduct](CODE_OF_CONDUCT.md).
