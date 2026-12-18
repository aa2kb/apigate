# Contributing to APIGate

Use the [quick start](README.md) and run all build and verification commands before opening a pull request. Include a test, describe compatibility and explain any migration or rollback. Keep the OpenAPI contract, CLI flags, role checks and examples aligned. Use synthetic data and local services.

Contribute only work you have permission to submit under Apache-2.0. Include third-party notices. Do not submit commercial interface code, icons, templates, generated builds, credentials or private data. Changes to the public file inventory require maintainer review before integration. Report vulnerabilities [privately](SECURITY.md).

After reviewing the staged diff and its licenses, run `python3 scripts/check-public.py --record-review` and stage `.github/reviewed.json` with the change. The fingerprint list is generated from the licensed registry without including the original source. Exact and whitespace-normalized checks complement human review. Check the code before pushing it to a public branch.
