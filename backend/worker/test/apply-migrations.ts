import { vi } from "vitest";

import { query } from "./postgres";

// The Worker's main module already loaded the app with the real modules. Starting again here lets every import in a
// test file, and the app behind request(), see that file's vi.mock() calls.
vi.resetModules();

// Global setup migrates a new database once. Test files run in sequence.
await query(`DO $$ BEGIN
  IF current_database() !~ '^apigate_test_[0-9a-f]{32}$' THEN RAISE EXCEPTION 'Expected a test database'; END IF;
  TRUNCATE users, teams, gateway_receipts CASCADE;
END $$`);
