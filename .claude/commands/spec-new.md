---
description: Scaffold a new Sir Miyaki spec from the template and register it in the index. Usage: /spec-new <title>
---

# /spec-new — author a new spec

Create a new spec file and register it.

## Procedure

1. Read [`specs/README.md`](../../specs/README.md) — the spec template + conventions + the current highest id.
2. Pick the **next zero-padded 4-digit id** (one above the current max; never renumber existing specs).
3. Create `specs/<id>-<kebab-title>.md` using the **spec template** from `specs/README.md`:
   - Fill **Title**, **Layer** (Foundation/Backend/Frontend/Integration), **Status: todo**, and propose **Depends on** based on what it needs.
   - Draft Goal, Source refs (cite the relevant `BACKEND.md §` / `README.md §` / `designs/components/*.jsx` — do not copy their contents), Contract/data, Acceptance criteria, Test/verify plan, Out of scope.
4. Add a row to the **status table** in `specs/README.md` (and to the dependency graph if it has dependencies).
5. Show the user the drafted spec and ask for any corrections before it's built.

Keep it declarative and cite sources; do not duplicate prototype content. Never edit anything under `designs/`.

$ARGUMENTS
