# Writing guides

Kgosi's own words, on the marketing site, store pages, product
descriptions, emails, and social posts, should read like a person wrote them.

## The rule

Before any Kgosi marketing or product copy ships, check it against the
humanizer guide in [`humanizer/SKILL.md`](humanizer/SKILL.md) and rewrite
anything it flags. This covers copy in `app/`, `components/`, `lib/`,
`prisma/seed.ts` and the Kgosi marketing site, and any text written for
store owners or shoppers. Code, commands, paths and legal wording keep their
exact form.

People and AI agents working in this repository follow the same rule. An
agent can read `humanizer/SKILL.md` as a set of instructions for editing
prose; it is text only, with nothing to install or run.

## Where the guide comes from

`humanizer/SKILL.md` is an unchanged copy of `SKILL.md` from
[blader/humanizer](https://github.com/blader/humanizer) by Siqi Chen,
taken from commit `a32f24407364c74c812b43c15926d638bee1e072` (version 4.0.0) on 12 December 2026.
It is used under the MIT licence; the licence and copyright notice are in
[`humanizer/LICENSE`](humanizer/LICENSE). The guide says its patterns
draw on Wikipedia's "Signs of AI writing" page.

To update it, copy the newer `SKILL.md` over this one, keep the licence file,
update the commit above, and add a line to the changelog.
