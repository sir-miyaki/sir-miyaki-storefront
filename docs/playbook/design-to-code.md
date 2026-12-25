# Design to code

Tshepo, 18 Dec 2026: "I don't want you to work on code. Rather, we look at the
designs and ensure that by the time we get on code, we exactly know what needs
to be done. And I don't want the behavior of cheating around the screens. What
we design must be implemented exactly as is."

## Before any screen code

1. **No screen code without written design approval.** Tshepo approves the
   finished mockup for every screen in the change, in writing. Quote the
   approval in the pull request. Until then, work stays in the mockups.
2. **The approved mockup is the specification.** Layout, spacing, type, colour,
   copy, icons, states and motion come from it. Where the mockup and the code
   disagree, the mockup wins. Where the mockup is silent, stop and get the
   design finished first; never invent the missing part in code.
3. **Write the screen and state list first.** In the pull request, list every
   screen the change touches and every state of each: empty, loading, filled,
   error, sold out, signed out, phone and desktop. Each one must exist in the
   approved mockup.
4. **Every control goes somewhere.** Each button, link and tab in the mockup
   maps to a real route, action or state. A control with nowhere to go is a
   design gap, fixed in the mockup before code.

## While building

1. Reuse the original components and tokens named in
   [`STYLE_RULES.md`](../../STYLE_RULES.md) section 1. A new screen invents no
   design of its own.
2. No placeholders, stub screens, fake data on real pages or "coming soon"
   panels that are not in the approved mockup.
3. Copy is word for word from the mockup, then checked against the humanizer
   guide in [`docs/writing/README.md`](../writing/README.md).
4. Motion changes how things arrive, never where they end up, and honours
   `prefers-reduced-motion`.
5. Speed work must not change the look. A change that only alters when
   something loads (for example lazy-loading a photo that keeps its fixed box)
   is allowed only if no blank box shows and the look check still passes. A
   change to format, size, crop, placeholder or layout is a look change and
   needs approval.
6. Before the first paint on a phone, only the styles, the fonts and the main
   photo may use the connection. Anything else on the page (thumbnails,
   related products, photos further down) waits until the page is laid out.
7. Build and test every size the mockup draws. A design file ending in `-p`
   is the phone version of the one without it. In email HTML, a `font:`
   shorthand resets `line-height`, so write the line height inside it.

## Before calling it ready

1. Take your own screenshots of the mockup and the built page, phone (390 wide)
   and desktop (1440 wide), for every state on the list, and compare them.
   List every difference in the pull request; the target is none.
2. The look check (`e2e/visual.spec.ts`) passes. Approved pictures change only
   after Tshepo's written approval, with the "Visual baselines" workflow.
3. The design-fidelity reviewer (see [pr-workflow.md](pr-workflow.md)) takes
   its own screenshots and comes back clean.
4. Never ask Tshepo how something looks. Check it yourself.
5. A shared part's tests compare every style rule's whole list of
   declarations with the values copied from the design, so no change of
   size, colour or layout slips through.

## Files read at run time

- A package or our own code that reads files from disk at run time (fonts,
  data files) must work from `.next/standalone`: mark the package in
  `serverExternalPackages`, list our files in `outputFileTracingIncludes`, build
  once and run the code from the standalone folder before calling it done.

## Phone and computer values, and who may act

- Read the phone design's own value for every part (paddings especially), even
  parts that look the same as on a computer.
- A note or message must not sit under a drawer or dialog; show it with the
  drawer closed or above it.
- Every owner-only page, route or action is tested with an owner, a staff
  member, a stranger and no one signed in.
