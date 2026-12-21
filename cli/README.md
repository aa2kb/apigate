# APIGate CLI

The `apigate` command line client. It reads the server's OpenAPI document, so its commands always match the API.

- `src/` holds `main.ts` (the Node entry), `run.ts` (the command runner), `model.ts` (how OpenAPI operations become commands), `store.ts` (the saved workspaces in `~/.apigate/config.yaml`) and `files.ts` (reading and writing that file).
- `scripts/build.ts` bundles the CLI into one dependency-free file, `backend/public/cli/apigate.mjs`, served at `/cli/apigate.mjs`.
- The command reference is generated into the docs site: https://apigate.dev/docs/cli/commands/

```sh
node backend/public/cli/apigate.mjs --version
```
