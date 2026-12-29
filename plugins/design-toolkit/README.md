# Design Toolkit

**Version:** 0.26.0 | **Status:** Beta | **Author:** Varde Labs

Design review tooling for UI work: `design-spec` makes the review material, `ui-inspect` measures the screen first, `design-audit` lists what is generic or broken on an existing screen, `clean-copy` cuts interface copy that should not exist, `design-system-sync` republishes a repo's Design System library after a merge, `site-taste` gives marketing pages an art direction, `design-system-doc` writes a repo's `DESIGN.md` from its real tokens, `draw-icons` draws custom SVG icon sets fitted to a product, `ui-layout` sets how app screens are laid out while they are built, and `ui-motion` sets how app interactions move.

## Install

See the repository README.

## Skills

| Skill | Fires on | Purpose |
|---|---|---|
| `design-spec` | Sending screenshots of a UI change, a reviewer asking to see a UI change or its states, a PR that changes a screen | Makes a quick card (one composed image) or a full sheet (a claude.ai Artifact republished each round). Starts from a state inventory checked against the server contract, captures headless at fixed viewports, 2x, in each colour mode the app ships, and checks the material before it goes out. |
| `ui-inspect` | Before capturing review material, after changing an app screen, "is anything clipped" | Measures the rendered screen at the design-spec viewports in each colour mode the app ships: overflow, clipped and covered text, contrast, font fallback, broken images, small text, type sizes and faces, line length, sideways rows, icons off the middle of their text, and icon-only buttons off the middle of the controls beside them, with per-repo exceptions in `.design-toolkit.json`. Each FAIL and WARN carries a fix. |
| `design-audit` | Before a redesign, a page that "looks AI-made", "audit this page" | Lints the source for generated-page tells (app or site rule set), measures the page with ui-inspect, captures it in each colour mode it ships, and orders every finding by the fix order with the shot that shows it. Presents through a design-spec card. Reports, never edits. |
| `clean-copy` | Before writing the text of a screen, reviewing any user-facing string, "clean up the copy" | Starts a new screen from its title and buttons with no secondary text, checks the facts behind the words in the code, then cuts interface copy that should not exist (restated labels, pre-empted worries, scar tissue from fixed bugs, copy that describes the system instead of the task) by a five-rung ladder, keeps legal, accessibility and safety text, and sets the shape of an error message. Reports each string as `file:line` with a rewrite or `cut`. |
| `design-system-sync` | The merge hook's notice, "sync the design system", "the library is stale" | Rebuilds a repo's private Design System library from its default branch in a temporary detached worktree, republishes it with the Artifact tool, and reports the commit and the cards that changed. The repo declares the artifact, source paths, and commands in `.design-toolkit.json`. |
| `site-taste` | Building, redesigning, or restyling a landing page, marketing site, portfolio, product page, or one-pager, including one that "looks AI-made" and should be rebuilt; a report-only ask goes to `design-audit` | Art direction for marketing pages, vendored from taste-skill v2. Deals a researched direction from a library of studied sites, writes the copy deck before markup, gates the page with its own linter and real-browser inspector, and runs a screenshot critique loop. |
| `design-system-doc` | "Write a DESIGN.md", "document this repo's design system", screens that keep drifting | Writes a repo-level `DESIGN.md` that every UI session reads first: tokens with light and dark values, type scale, spacing, component rules, measured rules named by their ui-inspect rule, and banned patterns. A script reads the repo's custom properties and token JSON and cites each value to `file:line`; each gap becomes an open question, never an invented value. Adds a pointer line to the repo's `CLAUDE.md`. |
| `draw-icons` | New or redrawn icons, icons in a named style or mood, own icons in place of an icon library, "add an icon for X" | Draws custom SVG icons, one or a full set, fitted to the product's type, corners, surfaces and density, or to the project's own icons. Settles the style's rules first and keeps them in a project `ICONS.md`, renders each icon on a contact sheet at display size before reporting it, and wires the icons in with `currentColor` and a fillable body. Vendored from ronykax/skills. |
| `ui-layout` | Before writing the markup of an app screen, "this screen is too busy", "simplify this page" | Rules for application screens: one dominant element, what data earns a place, grouping, control placement, clickable rows, long lists, one loading state, no dialog from a dialog, and tabs and filters in the URL. Ends with a removal pass. The repo's own design guide wins over it. |
| `ui-motion` | Building or reviewing how an app component moves or answers a press, hover, or drag, "should this animate", "review the animations" | Rules for motion in application UI: whether an element animates at all (by how often the user sees it), easing and duration, springs, press states, popovers that open from their trigger, tooltip timing, and gestures. Reviews motion code as a Before, After, Why table. Adapted from Emil Kowalski's emil-design-eng skill. |

### Routing

- **Building goes to `site-taste`; reporting goes to `design-audit`.** "This landing page looks AI-made" means a rebuild when the ask is to fix it, and an audit when the ask is to say what is wrong. design-audit reports and never edits. site-taste drives a build.
- **Building an app screen goes to `ui-layout`; checking one goes to `design-spec` and `ui-inspect`.** Dashboards, settings, forms, and other product UI are not marketing pages. `site-taste` states this in its description and does not fire on them.
- **CSS technique goes to `css-toolkit:good-css`.** good-css owns how to write the CSS: layout methods, cascade, tokens in code. `site-taste` owns art direction: what the page says, how it is composed, its type, palette, and pictures.
- **House rules and brand devices.** The `site-taste` house rules ban eyebrow labels, monospace, numbered lists of sections, thin rules, gradients, resting shadows, and some palettes. When a brand's own guide uses one of these on purpose, pass that rule to the inspector with `--allow <rule>` and say why in the review.
- **App motion goes to `ui-motion`; marketing motion goes to `site-taste`.** `site-taste`'s `references/motion.md` holds the rules both share, and `ui-motion` links to it and adds what an app needs. design-audit lints the motion tells a source line shows and sends the judged checks to `ui-motion`.
- **Icons go to `draw-icons`; icon alignment goes to `ui-inspect`.** draw-icons makes the SVGs. ui-inspect measures where they sit on a rendered screen. Brand logos stay official marks and are never redrawn.
- **`scripts/assets.mjs` calls external APIs.** It searches open collections (Openverse, Wikimedia Commons, museum and archive APIs) and downloads the pictures it picks. Run it only where the host may make those calls.

## Hooks

`ui-rules-on-edit` runs after a file is read or edited. The first time an agent touches UI code, it adds the short copy and layout rules to that agent's context and names `ui-layout` and `clean-copy`. Markup and style files count on a read or an edit. A script or Swift file counts only when the text read or written draws UI. It speaks once per agent, never blocks, and always exits 0. A session that had the rules gets them again right after a compaction. It does not see a file that a shell command reads or edits.

Both hooks start through `hooks/run-node.sh`, which looks for `node` on the PATH and then in the usual install folders. On a host with no `node`, they do nothing. On Windows without Git Bash, Claude Code runs them in PowerShell, and they need `node` on the PATH.

`design-system-sync-on-merge` runs after `gh pr merge`. When the PR merged into the default branch and touched the repo's declared source paths, it tells the session to run `design-system-sync` in the same turn. It stays silent otherwise, never publishes, and always exits 0. A repo with no `design-system-sync` block in `.design-toolkit.json` never hears from it. A merge outside a Claude session fires no hook; run the skill by hand, or let the next merge's run catch up.

## Requirements

`scripts/capture.mjs` and `ui-inspect`'s `scripts/inspect.mjs` need Node 22 or later and a Chromium-based browser. It uses `CHROME_PATH` when set, then an installed Chrome, Edge, or Chromium, then a Chromium that Playwright downloaded, from any of its cache folders (full build first, then the headless shell, newest first; on macOS the headless shell comes first, because the full build shows a Dock icon on each launch). On macOS a `CHROME_PATH` that points at the Chrome for Testing app moves to the headless shell when one is installed, for the same reason. It installs nothing. If the script ends before it closes Chrome, on exit or on SIGINT, SIGTERM, or SIGHUP, it kills that Chrome. On a Linux host that blocks the Chromium sandbox, it retries once with `--no-sandbox`, as Playwright does there by default, and prints a note. If Chrome hangs at start, it kills that Chrome and retries once with a fresh profile.

`design-spec`'s `scripts/capture-motion.mjs` uses the same browser and also needs ffmpeg with the libx264 encoder, from `FFMPEG_PATH` or the path. It fails with an install hint when ffmpeg is missing.

`site-taste`'s `scripts/inspect.mjs` is upstream's and has none of these fallbacks. It uses `CHROME_PATH` or an installed Chrome, Edge, or Chromium. On a host with no installed browser, set `CHROME_PATH` to a Playwright Chromium. On a host that blocks the Chromium sandbox, point `CHROME_PATH` at a wrapper that adds `--no-sandbox`.

`draw-icons`'s `scripts/sheet.mjs` needs Node and two npm packages, `@resvg/resvg-js` and `sharp`, pinned by the vendored lockfile. The skill installs them on first use with `npm install --prefix <skill-dir>/scripts`, which writes `node_modules` inside the installed plugin. A plugin update removes that folder, and the next sheet installs it again. On a host with no npm registry access, render the icons another way; the skill accepts any way to see the pixels.

## Upstream

`skills/design-spec/scripts/lib/cdp.mjs` is vendored byte-identical from [Leonxlnx/taste-skill](https://github.com/Leonxlnx/taste-skill) under the MIT License. `scripts/lib/LICENSE` holds the notice and `scripts/lib/UPSTREAM` records the pinned commit. `references/critique.md` is adapted from the same repo's critique reference.

`skills/design-audit/scripts/lint.mjs`, its rules, and `references/tells.md` are adapted from the same commit's linter, tells registry, and redesign skill; that folder's `UPSTREAM` lists what changed. `skills/ui-inspect/scripts/lib/probe.mjs` and `rules.mjs` are adapted from the same commit's inspector, under the same license; that folder's `UPSTREAM` lists what changed.

`skills/site-taste/` is vendored from the same repo and commit under the same license: `SKILL.md`, `references/`, `library/`, `scripts/`, and `assets/base.css` and `assets/base.js`, byte-identical except the `SKILL.md` frontmatter, a table of three judged house rules, and a reduced-motion gate on the press scale in `references/motion.md` and `assets/base.css`. Its `LICENSE` holds the notice and its `UPSTREAM` lists what was taken, changed, and left out. Its `scripts/lib/cdp.mjs` is the same file as design-spec's copy, and a test fails when the two differ.

`skills/design-system-doc/references/laws.md` is adapted from the same commit's type, colour, and layout references and its `stitch-skill`; that folder's `UPSTREAM` lists what changed.

`skills/design-audit` also adapts parts of [pbakaus/impeccable](https://github.com/pbakaus/impeccable) under the Apache License 2.0: fourteen detector rules, rewritten as source patterns in `scripts/lib/lint-rules.mjs`, and the edge-case and platform references in `references/impeccable/`. Its iOS and Android notes derive from ehmo's MIT-licensed `platform-design-skills`. `NOTICE.md` holds both credits, and `references/impeccable/UPSTREAM` lists the rules ported, skipped as duplicates, and left for a rendered-page check.

Four smells come from birep's gist [LLM UI Smells](https://gist.github.com/birep/bb865b2799d3f86d55fde62d7911afbb): the `fake-telemetry`, `card-inception`, and `tasteful-ai-look` rules in design-audit, clean-copy's rung on copy that describes the system, and site-taste's judged house rules. The ideas are the gist's; the prose, patterns, and fixtures are ours, with a few short example strings quoted from it. `NOTICE.md` holds the credit.

Many of the app-screen rules come from grant's X post on [the UI mistakes AI coding agents repeat](https://x.com/gwevans6/status/2135441238375489556): `skills/ui-layout/`, clean-copy's section on writing a screen, the UI rules hook, and the `secondary-text` and `text-separator` rules in design-audit. The ideas are the post's; the prose, patterns, and fixtures are ours, with a few short example strings quoted from it. `NOTICE.md` holds the credit.

`skills/draw-icons/` is vendored from [ronykax/skills](https://github.com/ronykax/skills) under the Apache License 2.0: `SKILL.md`, `references/styles.md`, and `scripts/` with its lockfile, byte-identical except one added sentence in the `SKILL.md` frontmatter description. Its `LICENSE` holds the license, `NOTICE.md` the credit, and its `UPSTREAM` lists what was taken, changed, and left out. To re-sync it, copy the files its `UPSTREAM` lists from the new commit, keep the frontmatter description's added sentence, and update the pin in `UPSTREAM` and the file hashes in `tests/draw-icons.test.mjs`.

`skills/ui-motion/SKILL.md` is adapted from Emil Kowalski's [emilkowalski/skills](https://github.com/emilkowalski/skills) `emil-design-eng` skill under the MIT License, rewritten in our own words for application UI. Its `LICENSE` holds the notice and its `UPSTREAM` records the pinned commit and what was taken, changed, and left out.

To re-sync, copy the files `skills/site-taste/UPSTREAM` lists from the new commit's `skills/taste-skill/` over `skills/site-taste/`, keeping the local changes its `UPSTREAM` lists, and copy `scripts/lib/cdp.mjs` to design-spec too. Carry any fixes in the inspector's probe and rules, and in the linter, its rules, and `tells.md`, over to ui-inspect and design-audit by hand, and any fixes in the type, colour, and layout references and `stitch-skill` over to design-system-doc's `laws.md`. Update the five `UPSTREAM` files, and run the tests.

## Tests

```bash
node --test 'plugins/design-toolkit/tests/*.test.mjs'
```

A test that needs Chrome, ffmpeg, Linux fonts or the draw-icons npm packages skips when they are missing, and fails by name instead when `VL_REQUIRE_DEPS=1` is set, so a host that should have them cannot pass green by skipping. The capture suite renders a local fixture page and both templates in headless Chrome, and skips when no browser is installed. The inspect suite runs every rule against a broken fixture and a clean one, and also skips with no browser. The site-taste suite checks that its `cdp.mjs` matches design-spec's, and lints and inspects a synthetic landing page, which must pass with 0 FAIL; the inspect step skips with no browser. The design-system-doc suite runs the token script on a fixture repo and checks that every cited value is on its cited line. The draw-icons suite checks that its files match hashes taken at the `UPSTREAM` pin and that the skill loads under its name, and renders a fixture icon to a sheet when the sheet's npm packages are installed; that step skips otherwise. The Playwright lookup suite builds fake browser caches in a temp folder and needs no browser.
