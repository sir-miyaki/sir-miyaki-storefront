---
description: Build a single Sir Miyaki spec end-to-end via a dev + test agent pair. Usage: /spec <id>
---

# /spec — build one spec (dev + test pair)

Implement a single spec from [`/specs`](../../specs/README.md), to completion and independently verified, by deploying a **dev** agent (`spec-builder`) and a **test** agent (`spec-tester`) for that spec.

## Procedure

1. Resolve the target spec id from the argument (e.g. `0015`). If none was given, read [`specs/README.md`](../../specs/README.md) and pick the next `todo` spec whose dependencies are all `done` (same recommendation `/spec-status` would make), and confirm it with the user.
2. Check the spec's `depends-on` are all `done`. If not, report the blocker and stop.
3. **Dev pass** — delegate to **`spec-builder`**: "Implement spec <id>." It reads the spec + deps + CLAUDE.md + cited `designs/` sources, writes the production code, and self-checks (build/boot + existing suite).
4. **Test pass** — delegate to **`spec-tester`**: "Author and run the full acceptance suite for spec <id>." It writes one or more tests for **every** acceptance criterion + the Test/verify plan, runs them, and returns a coverage matrix (criterion → test → pass/fail).
5. **Red-green loop** — if the tester reports failures, hand the failing-criteria matrix back to `spec-builder` to fix the implementation, then re-run `spec-tester`. Repeat until every acceptance criterion is green. (Dev edits implementation only; tester edits tests only.)
6. The `spec-tester` flips the spec's row in `specs/README.md` to `done` once all criteria pass. Confirm it did.
7. Report what was built, the final coverage matrix, files changed, and anything deferred.

Optionally run the two agents concurrently from the start (the tester derives tests from the spec contract, not the implementation) and converge in the loop — but a spec only reaches `done` after the tester's green verdict. Never edit anything under `designs/`.

$ARGUMENTS
