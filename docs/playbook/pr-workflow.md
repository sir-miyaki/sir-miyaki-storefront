# Pull request workflow

From a clean `develop` to a verified change on staging.

## Order of work

1. **Finish open pull requests first.** Tshepo, 17 Dec 2026: "All prs need to
   be completed before next build." No new build work starts while a pull
   request is open.
2. **One file, one owner.** If another branch is already changing a file
   (for example `package.json` and `package-lock.json` during a dependency
   update), do not change it in parallel. Wait, or agree who owns it.

## Branch and change

1. One feature branch per change, cut from the latest `develop`. Pull request
   into `develop`, never into `main`.
2. Merge `develop` back into a branch that is still open whenever `develop`
   moves. In `CHANGELOG.md` conflicts, keep both: `develop`'s entries first,
   then the branch's, both under `## Unreleased`.
3. Add a `CHANGELOG.md` entry in plain words: what changed for a visitor or
   owner, and whether anything looks different.
4. Fill in the pull request template. Its description opens with "Before:" and
   "After:" paragraphs.
5. No secret value anywhere: code, commits, pull request text, changelog, logs.
   Never commit `.env`.

## Tests

1. While working, run only the tests for the area you changed.
2. Before pushing, run the full suite once:
   `npx vitest run --coverage` with the test database running, plus
   `npx tsc --noEmit`, `npm run lint` and `npm run style:check`.
3. Coverage floors in `vitest.config.ts` only go up. Never skip, disable or
   quarantine a test.
4. A wall of failures after a small change usually means the environment, not
   the change: check the test database is running before reading failures.
5. Every behaviour change gets a test that would fail without it.

## Review (one batched round)

Cost-friendly (Tshepo, 17 Dec 2026): one reviewer agent at a time, one batched
review round per pull request, no duplicate CI runs.

The round always covers all five reviewers in
[`STYLE_RULES.md`](../../STYLE_RULES.md) section 3: code (correctness, no
shortcuts), security, design fidelity (own screenshots), tester (uses the site
as visitor and owner, phone and desktop) and test reviewer (weak tests,
untested paths). None of them wrote the code. Fix every finding and review the
fixes again until every reviewer comes back clean. Put each final verdict in
the pull request.

## Merge and verify

1. Merge into `develop` without asking once every reviewer is clean and every
   check that ran on the pull request is green: the Security, CI / Deploy,
   E2E, Speed and Attack tests workflows (each runs only when its files
   change), plus any workflow the change adds.
2. A failing check is fixed, never bypassed. Budgets in `lighthouserc.json`
   only get stricter.
3. After the merge, confirm the `develop` checks and the staging deploy pass,
   and that staging still asks for its password.
4. **Never merge into `main` without Tshepo's yes.** `main` deploys kgosi.shop,
   which stays closed until Tshepo says to open it.
5. If a step is refused by a tool or a permission, stop and report it. Never
   route around a refusal.
