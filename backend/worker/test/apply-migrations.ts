import { query } from "./postgres";

// Global setup migrates a new database once. Test files run in sequence.
await query(`DO $$ BEGIN
  IF current_database() !~ '^apigate_test_[0-9a-f]{32}$' THEN RAISE EXCEPTION 'Expected a test database'; END IF;
  TRUNCATE users, teams, gateway_receipts CASCADE;
END $$`);
