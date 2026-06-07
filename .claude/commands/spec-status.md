---
description: Show Sir Miyaki spec progress and recommend the next spec to build.
---

# /spec-status — progress dashboard

Report build progress across all specs and recommend what to do next.

## Procedure

1. Read [`specs/README.md`](../../specs/README.md) — the status table + dependency graph.
2. Cross-check against the codebase where cheap (e.g. does `prisma/schema.prisma` have models for 0002? do the `app/api/*` route handlers exist for the backend specs? do the screen routes exist?) and flag any drift between a spec marked `done` and what's actually present.
3. Print:
   - A compact table: ID · Title · Layer · Status.
   - Counts by status (todo / in-progress / done) and overall % complete.
   - **Recommended next spec**: the lowest-id `todo` spec whose `depends-on` are all `done`. If several are unblocked, list them and note `/build-app` can run them in order.
   - Any blockers (a spec whose dependencies aren't done) or drift found in step 2.

Read-only: do not modify specs or code.

$ARGUMENTS
