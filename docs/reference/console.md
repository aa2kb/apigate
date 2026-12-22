# Run the APIGate console

The `frontend/` folder on main contains a browser application from the last successful deployment. It does not include a backend or the landing site. The public repository contains the server, API and CLI separately. The temporary CLI demo is not a persistent server.

1. Deploy the management server with its own database, identity provider and encryption key. Register the exact HTTPS console origin with Clerk and the server's `CLERK_AUTHORIZED_PARTIES`. Configure your own callback URL, application domain and DNS.
2. Copy the five console files in `frontend/` (not this README) to an empty web root. Keep `NOTICES.txt`. Set `clerkPublishableKey` in the served copy of `config.json` to the browser publishable key from your own Clerk application. Never put a secret, bearer token or server key in this file. Anyone can read it.
3. Leave `apiOrigin` empty to call the same origin. Reverse proxy `/api/*` to your management server, preserving methods and authorization headers. This also serves avatar URLs. Alternatively supply an HTTPS API origin without a trailing slash or path and allow your specific console origin and headers on that server. Keep a same-origin proxy for relative avatar URLs.
4. Serve the console at the root of its host. Return `index.html` for navigation to `/`, `/welcome`, `/teams/*`, `/sign-in/*` and `/connect/done`. There is no `/app` route. Never rewrite a missing API route to the app shell. Revalidate the config and unversioned app files on every release.

Example runtime file, with a placeholder to replace

```json
{"apiOrigin":"","clerkPublishableKey":"pk_test_REPLACE_ME"}
```

Example Caddy site, with both example hosts and the root directory to replace

```caddyfile
console.example.com {
    handle /api/* {
        reverse_proxy https://api.example.com {
            header_up Host api.example.com
        }
    }
    handle {
        root * /srv/apigate/console
        header Cache-Control "no-cache"
        try_files {path} /index.html
        file_server
    }
}
```

Open `/api/health` and check for `status` equal to `ok`. In a fresh browser open `/` and look for the sign-in screen. A missing key or unavailable API produces a setup error. Use a separate operator-controlled Clerk instance. This process does not authorize your website to use the hosted service's accounts.

For upgrades pin a reviewed public commit, replace the complete folder and reapply your configuration separately. Roll back by restoring the previous directory and its matching server. The console is a compiled end product, not a collection of reusable UI components.
