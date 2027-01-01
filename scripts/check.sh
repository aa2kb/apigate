#!/usr/bin/env bash
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
export NEXT_TELEMETRY_DISABLED=1 WRANGLER_SEND_METRICS=false
python3 scripts/check-public.py
pnpm install --frozen-lockfile
pnpm audit --prod --audit-level high
pnpm run check:root
pnpm run check:workflows
# The type checks also write the generated types that the lint check reads.
pnpm run typecheck
pnpm --dir docs run typecheck
pnpm run lint
pnpm test
pnpm run build
pnpm demo
