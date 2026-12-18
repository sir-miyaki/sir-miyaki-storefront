# Kgosi development playbook

How work on Kgosi is done, written so any person or agent can follow it without having been part of
earlier work.
It grows with every lesson: when a review, a test, a CI run or Tshepo's
correction shows a miss, the lesson goes into the matching file below in the
same pull request that fixes the miss.

[`STYLE_RULES.md`](../../STYLE_RULES.md) holds Tshepo's rules and wins over
everything here. This playbook says how to follow them day to day; it never
loosens them.

| File | Use it when |
| --- | --- |
| [design-to-code.md](design-to-code.md) | Any change to a screen, page, component, copy or motion |
| [pr-workflow.md](pr-workflow.md) | Every change, from branch to merge into `develop` |
| [security-testing.md](security-testing.md) | Anything touching sign-in, payments, data, dependencies, CI or the server |
| [lessons.md](lessons.md) | Before starting work (read it), and whenever something went wrong (add to it) |

## How the playbook gets stronger

1. A miss is anything that a reviewer, a test, a CI check, staging or Tshepo
   caught after the work was called ready.
2. In the pull request that fixes it, add one dated line to
   [lessons.md](lessons.md): what went wrong, why, and the rule that stops it
   happening again.
3. If the lesson changes how work is done, also add or change the rule in the
   matching playbook file, and say so in the pull request under "Playbook".
4. Rules here only get stricter. Removing or loosening a rule needs Tshepo's
   written approval, quoted in the pull request.
5. Anyone who keeps a saved copy of these files (for example an agent's saved
   instructions) takes a fresh copy from `develop` after each merge that
   changes this folder.
