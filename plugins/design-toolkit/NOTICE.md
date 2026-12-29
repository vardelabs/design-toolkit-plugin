# Third-Party Notices

## Impeccable

Parts of `skills/design-audit` are adapted from Impeccable by Paul Bakaus: the logic of fourteen detector rules, now source patterns in `scripts/lib/lint-rules.mjs`, and the references in `references/impeccable/` (`harden.md`, `ios.md`, `android.md`).

**Original work:** https://github.com/pbakaus/impeccable
**License:** Apache License 2.0, in `skills/design-audit/references/impeccable/LICENSE`
**What changed:** `skills/design-audit/references/impeccable/UPSTREAM`

## Platform Design Skills

Impeccable's `ios.md` and `android.md`, copied into `skills/design-audit/references/impeccable/`, are distilled from ehmo's `platform-design-skills` (Apple Human Interface Guidelines and Material Design 3 rules).

**Original work:** https://github.com/ehmo/platform-design-skills
**License:** MIT
**Author:** ehmo

## draw-icons

`skills/draw-icons` is vendored from ronykax's `skills` repo: `SKILL.md`, `references/styles.md`, and `scripts/` (`sheet.mjs` and its npm manifest and lockfile), byte-identical except a sentence added to the `SKILL.md` frontmatter description.

**Original work:** https://github.com/ronykax/skills
**License:** Apache License 2.0, in `skills/draw-icons/LICENSE`
**What changed:** `skills/draw-icons/UPSTREAM`

## LLM UI Smells

Four checks take their ideas from birep's gist "LLM UI Smells & How to Avoid Them": context leakage in copy (clean-copy's "Does it describe the system" rung), fake telemetry, card inception, and the second-order "tasteful AI" look (the `fake-telemetry`, `card-inception`, and `tasteful-ai-look` rules in `skills/design-audit/scripts/lib/lint-rules.mjs`, and the judged house rules in `skills/site-taste/SKILL.md`). The prose, patterns, and fixtures are our own; a few short example strings are quoted from the gist.

**Original work:** https://gist.github.com/birep/bb865b2799d3f86d55fde62d7911afbb
**Author:** birep

## emil-design-eng

`skills/ui-motion/SKILL.md` is adapted from Emil Kowalski's `emil-design-eng` skill: its rules for whether to animate, easing and duration, springs, press states, origin-aware popovers, tooltip timing, gestures, and its Before, After, Why review format, rewritten in our own words for application UI.

**Original work:** https://github.com/emilkowalski/skills
**Author:** Emil Kowalski
**License:** MIT, in `skills/ui-motion/LICENSE`
**What changed:** `skills/ui-motion/UPSTREAM`

## Repeated AI UI Mistakes

Many of the rules for app screens take their ideas from grant's X post on the UI mistakes AI coding agents repeat: `skills/ui-layout/SKILL.md`, "When You Write a Screen" in `skills/clean-copy/SKILL.md`, the short rules in `hooks/ui-rules-on-edit.mjs`, and the `secondary-text` and `text-separator` rules in `skills/design-audit/scripts/lib/lint-rules.mjs`. The prose, patterns, and fixtures are our own; a few short example strings are quoted from the post.

**Original work:** https://x.com/gwevans6/status/2135441238375489556
**Author:** grant (@gwevans6)
