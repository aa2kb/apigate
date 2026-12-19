# Compiled console

This folder holds the finished APIGate web application: `index.html`, `app.js`, `app.css`, `config.json` and `NOTICES.txt`. The production release job writes it. Never edit it by hand.

To self-host it, serve these five files from an empty web root, set `clerkPublishableKey` in the served `config.json` and proxy `/api/*` to your management server. The full steps, with a Caddy example, are in [Run the APIGate console](../docs/reference/console.md). Terms for the compiled application are in [NOTICE](../NOTICE).
