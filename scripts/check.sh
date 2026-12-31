#!/usr/bin/env bash
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
export NEXT_TELEMETRY_DISABLED=1 WRANGLER_SEND_METRICS=false
python3 scripts/check-public.py
pnpm install --frozen-lockfile
pnpm audit --prod --audit-level high
pnpm run check:root
pnpm run check:workflows
pnpm run lint
pnpm run typecheck
pnpm --dir docs run typecheck
pnpm test
pnpm run build
pnpm demo
