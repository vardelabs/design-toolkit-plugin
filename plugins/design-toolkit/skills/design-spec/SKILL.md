---
name: design-spec
description: Makes the review material for a UI change, the way a product design team would. A quick card (one composed image, inline in chat) for a small change, or a full sheet (a private claude.ai Artifact, republished to one URL each round) for a build with states the reviewer cannot reach in the dev preview. Starts from a state inventory checked against the code and the server contract, captures with a headless script at fixed viewports, 2x, in each colour mode the app ships, records an animation or transition as a GIF and MP4, and checks the material before it goes out. Use when you are about to send screenshots of a UI change, when a reviewer asks to see a UI change or its states, when a PR changes what a screen looks like or does, or on "show me the UI", "send screenshots", "design review", "before and after". Do NOT use for marketing-page art direction or for a non-visual change.
---

**Version:** 0.3.0 -- see git history for changes.

# Design Spec

A reviewer judges a UI change only from what you send. Loose, unlabeled, oddly cropped screenshots make the reviewer ask for each state, and a stale frame shows something that is not on the screen. This skill makes review material that answers those questions before they are asked.

`<skill>` below is this skill's folder. Keep working files (shots, filled templates) in the session scratchpad, never in the repo.

## Pick the Format

Make the state inventory (Step 1) first, then pick:

| Format | Use when | Delivery |
|---|---|---|
| **Quick card** | The reviewer can reach every state in the inventory in the dev preview. | One PNG at 2x, inline in chat, with every state in it. |
| **Full sheet** | The inventory holds states the reviewer cannot reach in the dev preview: error paths, mocked data, large counts, long text, narrow windows. Also every card that `capture.mjs --card` refuses as too tall. | A private claude.ai Artifact, republished to the same URL each round. |

Even a one-screen tweak gets a quick card, not a bare screenshot.

## Step 1: Inventory the States

List every state before you capture anything. Read two sources:

1. **The code of the changed screen.** Each branch that changes what renders is a state: empty, loading, error, one item, many items, long text, disabled, focused, and each width the layout changes at.
2. **The server contract.** For each state, find where the server produces the data that drives it. Cite the file and line.

A state the server cannot produce must not appear. Remove it from the inventory, and flag the client code that renders it as dead code in the PR.

> **Example (synthetic).** A filter menu shows status values. A mocked preview showed new values appear after the user adds a project type. The server builds the list only from the status field's allowed values, so adding a project type never changes it. That state is impossible: drop it, and flag the mock path as dead code.

Write the inventory as a table and keep it for Step 5:

| Screen | State | Source | Server can produce it? (cite) |
|---|---|---|---|
| Composer | Upload failed | Fixture: upload endpoint returns 413 | Yes, `api/upload.py:88` |

Label each state **Real server** or **Fixture: <what>**. Fixtures use synthetic data only; never name a real firm, client, or person. To drive a page into a fixture state, especially behind a sign-in, follow `references/fixtures.md`.

## Step 2: Capture

Cut the text first. When the change adds or edits text a user sees, list each new string and walk it down `design-toolkit:clean-copy`'s ladder, and delete what the user can act without. When the change builds or alters an app screen, also run `design-toolkit:ui-layout`'s removal pass on what it changed. When the ask is only to show a screen, edit nothing. A reviewer should never be the one to find a sublabel nobody needs.

Then run `design-toolkit:ui-inspect` on each screen and fixture state, with the same `--viewport`, `--theme-toggle`, `--cookies`, `--wait-for`, `--settle`, and `--blur` you will capture with, from inside the app's repo so it reads the repo's `.design-toolkit.json`. Fix every FAIL before you capture; a shot of a broken screen goes back for another round. Keep each `--json` report for the full sheet.

Use `scripts/capture.mjs`. It drives Chrome headless (Node 22+, no npm install), so every shot is a fresh paint of the final layout. It looks for `CHROME_PATH`, then an installed Chrome, Edge, or Chromium, then a Chromium that Playwright downloaded (`PLAYWRIGHT_BROWSERS_PATH`, `~/.cache/ms-playwright`, `~/Library/Caches/ms-playwright`, or `%LOCALAPPDATA%\ms-playwright`).

```bash
node <skill>/scripts/capture.mjs --url http://localhost:5173/composer --out <scratch>/shots --name composer-after --selector '[data-testid=composer]' --viewport desktop --viewport narrow
```

| Option | Default | Use |
|---|---|---|
| `--viewport` | `desktop` | `desktop` (1280x800), `narrow` (400x800), or `WIDTHxHEIGHT`. Repeat for several. |
| `--theme` | each mode the app ships | `light` or `dark`. Repeat to pick. Each theme is a separate shot. A mode the app does not ship fails. |
| `--selector` | whole viewport | Crop to this element plus `--margin` (default 96px). Repeat it to crop to the union of several elements, for example a dialog and a menu that opens past its edge. |
| `--theme-toggle` | none | The app's own theme control, clicked to reach its other mode, for an app whose dark mode is a setting it saves rather than the system setting. Repeat it for a control inside a menu: each is clicked in order. The page waits `--settle` before the first click and again after the last, so a control that hydrates late still works. |
| `--cookies` | none | Path to a JSON file holding an array of CDP cookie objects, for a page behind a sign-in. |
| `--wait-for` | none | A selector that must exist before the shot. |
| `--settle` | `300` | Milliseconds to wait after load. |
| `--blur` | off | Blur the focused element before the shot. |
| `--full-page` | off | With no `--selector`, capture the document's whole scroll width and height instead of the first screen. |
| `--scale` | `2` | Device pixels per CSS pixel: `2`, or `4` for a guide shot. |
| `--guide` | none | Draw a 1-device-pixel `#00aaff` line across the shot at an element's `top`, `middle` (the default), or `bottom`, measured from the page, as `css[:edge]`. Repeat for several. |

It writes `<name>-<viewport>-<theme>.png` at 2x, or at `--scale`, and prints JSON per shot, with each guide's measured `y`. Treat any `brokenImages` or `pageErrors` entry as a failed capture.

The capture rules:

- **Fixed viewports.** Before and after use the same viewport and the same crop.
- **Only the colour modes the app ships.** Before it shoots, `capture.mjs` loads the page with light and then dark requested. It reads the rendered pixels, so a theme painted as a gradient or image on a wrapper counts. Dark counts only when the page renders dark once dark is requested, or when the app's own control (`--theme-toggle`) switches it. A theme attribute in the markup, or dark rules in a framework's CSS, prove nothing on their own. When the app ships one mode, it shoots that mode only. Never set a theme attribute or class that the app's own code does not set.
- **Say which modes you captured.** Every shot carries a `colorModes` field. Copy it into the card or sheet data as it is. Its note prints in the footer, such as "Dark mode: not supported, captured light only." When an app has a dark mode the check missed, find the control that switches it and pass `--theme-toggle`. An app that keeps the choice only in a saved account setting, with no control on the page, shows one mode per sign-in: capture once with a light account's `--cookies` and once with a dark one's, and each run reports the mode it saw.
- **2x, with room around the content.** A shot keeps enough of the surrounding screen to show where the content sits: the controls beside it and the section it belongs to. It does not need the full window. The default `--margin` gives a `--selector` crop that room; raise it if the neighbours still do not show. Never upscale a shot.
- **Element shots go through `capture.mjs`.** A browser tool's own element screenshot, such as Playwright's `locator.screenshot`, crops flush to the element with no margin. Do not use one for review material.
- **Before comes from `main`.** Add a worktree of `origin/main`, run its dev server on another port, and capture it with the same arguments and `--name <screen>-before`.
- **Animations are frozen** and reduced motion is on, so a shot never catches a transition halfway. A state whose point is the motion itself goes through Capture Motion below.
- **No focus ring a person never sees.** A state that a script opened (a dialog, a menu) keeps focus where the script put it, and the shot draws its ring. Pass `--blur`, unless the state you show is the focus state itself.
- **Never send a stale frame.** If you must use the Claude desktop browser pane (for example, no cookies for a signed-in page), make the pane visible and take a fresh screenshot after it repaints. A hidden pane does not repaint, so a shot taken while it is hidden can show an old or blurred frame.
- **Sandbox blocked.** On a Linux host that blocks unprivileged user namespaces (Ubuntu 23.10 and later), Chromium has no usable sandbox. `capture.mjs` then retries once with `--no-sandbox` and prints a note. Capture only pages you trust: your own dev server, `main`, and the templates.
- **Zoom crops for each changed element.** Crop the element itself with `--selector` and a small `--margin` (8 to 14), before and after, in each mode. These show the change large. A zoom is the one shot that may sit tight, because the whole-screen pair of the same element carries the context, so never send a zoom without that pair.
- **Guide shots for an alignment or spacing fix.** Draw a guide at the reference the fix aims for, such as `--guide '.file-zoom:middle'` for icons meant to sit on the zoom control's middle, so the off-centre ink shows against the line. The guide is measured from the page; never draw one by eye or by hand. Crop to the row with `--selector` and a small `--margin`, at `--scale 4`, so a 1px offset spans 4 image pixels. Keep that crop at most 556 CSS px wide, so the card shows it at full size. A guide for an element in an open modal dialog or popover is drawn above it. Shoot before and after with the same arguments.
- **`--selector` takes the first match.** A class that a parent row also carries matches the parent. Narrow it with `:has()` or a more specific path.
- **An element inside its own scrolling pane, below the fold,** can crop to the wrong region. Use a taller `--viewport`, such as `1280x1600`.
- **No browser at all.** If `capture.mjs` finds no browser, not even a Playwright Chromium, and the session has no browser pane, say so to the reviewer and stop. Do not send loose screenshots from another tool in place of the card or sheet.

### Capture Motion

Frozen shots stay the default. Record a clip only for a state whose point is the motion: an animation, a transition, a loader, a panel that opens. Use `scripts/capture-motion.mjs`. It needs the same browser as `capture.mjs`, plus ffmpeg (`FFMPEG_PATH`, else `ffmpeg` on the path), and fails when ffmpeg is missing.

```bash
node <skill>/scripts/capture-motion.mjs --url http://localhost:5173/check --out <scratch>/shots --name check-loader --selector '[data-testid=field-check]' --duration 1600 --close-up '.loader'
```

It steps the page through time, never in real time, so every frame lands at its exact moment and light and dark stay in step:

- When the page has a `window.frame(ms)` hook, each frame calls it with the time in milliseconds. A canvas or script-driven animation needs this hook; add it in a fixture page that runs the product's own draw code.
- Every CSS animation, CSS transition, and Web Animation is paused and set to the frame's time.
- An animation that starts before the clock is paused at its start, so it plays from there. An animation that starts while `--wait-for` waits, or from a `--theme-toggle` click to the end of `--settle`, runs free; one still running after either is held from its start. One the hold paused before the wait stays paused, so a page whose first-paint animation mounts the `--wait-for` target times out. A CSS transition is the exception: it jumps to its end, so the clip never replays the theme change.
- A clip fails when every theme's frames are all the same. A theme that is still on purpose records beside one that moves, and the output names it in `"stillThemes"`. A transition needs its trigger: `--click` clicks it, waits two frames for the app to update, and the clock then sets the transition back to its start.

| Option | Default | Use |
|---|---|---|
| `--duration` | `2000` | Clip length in ms. The last frame falls one frame before it. For a loop, use exactly one cycle, so the GIF loops without a jump. For a transition, run past its end, so the last frames hold its end state. |
| `--fps` | `25` | Frames per second. A GIF stores each delay in hundredths of a second, so 25 plays at true speed and 30 runs fast. |
| `--click` | none | A selector clicked as the clock starts, to trigger a transition. Repeat for several, in order. |
| `--selector`, `--margin` | whole viewport, `24` | Crop, as in `capture.mjs`. The crop holds the element's box at every frame of the clip, so a panel that opens and an element that slides in both fit. |
| `--close-up` | none | One element, shot again at `--close-up-scale` device pixels per CSS pixel (default `8`) with `--close-up-margin` (default `8`). The CSS viewport stays the same, so the layout does not change. |
| `--strip` | `5` | Key frames in each strip, from the first frame to the last. |
| `--reduced-motion` | off | Asks for reduced motion. A page that stops moving is then recorded, not refused, and the output says `"moving": false`. |
| `--viewport`, `--theme`, `--theme-toggle`, `--cookies`, `--wait-for`, `--settle` | as `capture.mjs` | One viewport per run. |
| `--keep-frames` | off | Keep the frame PNGs under `<name>-frames/`. |

It writes `<name>.gif` and `<name>.mp4`, with each colour mode the app ships side by side, light on the left, and `<name>-strip-<theme>.png`, the key frames left to right. `--close-up` adds the same set as `<name>-close`, in the colour modes the page ships at the close-up's own scale. Each frame is a fresh paint at 2x, and nothing is upscaled. It prints JSON with each file, the crop, `colorModes`, `brokenImages`, and `pageErrors`; treat any broken image or page error as a failed capture.

- **Check app motion before you record it.** On an app screen, hold each animated state to `design-toolkit:ui-motion`: whether it should move at all, its easing and duration, and its transform origin. Fix what fails first, and say in the look-for line what the motion should show.
- **Reduced motion is its own state.** When the app changes its motion under reduced motion, put that state in the inventory and record it with `--reduced-motion`. An app that stops the motion shows a still clip; say so in its look-for line.
- **Before and after.** Record `main` with the same arguments and `--name <state>-before`.
- **Keep clips small.** A clip is for one element or one panel. Crop tight with `--selector`, and keep it to one cycle. The sheet carries each GIF inline, inside its 12 MB bake limit.

## Never Open a Draft in the Preview Pane

The reviewer reads review pages where they chose to (Step 4). On the Claude desktop app, writing an `.html` file with the Write tool opens it in the app's Browser preview pane. That pane is not the artifact pane, which a publish opens and Step 4 closes. The rule covers every page you send, a template or a page you built yourself. So:

- Fill a template only with `scripts/fill.mjs`, run through the shell. Build a custom page through the shell too (a heredoc or a script), never with the Write tool. Write the data as a `.json` file, which is safe, and never create or rewrite the `.html` with the Write tool.
- Change a filled page by editing its `.json` and running `fill.mjs` again.
- Check renders headless with `capture.mjs`. Never look at the sheet in the preview pane.

```bash
node <skill>/scripts/fill.mjs <skill>/assets/sheet.html <scratch>/sheet.json <scratch>/sheet.html --title "Composer Attach Button"
```

## Write for a Designer

The summary, titles, and look-for lines are read by a designer or a product person, not by the person who reviews the code. Write what the person using the app sees and does, in the app's own words: its button labels, headings, and menu names.

Keep the summary to three lines or fewer at the sheet's full width, and on the card. It runs the full width of the page, so three lines hold about 60 words. When it runs longer, the rendered card or sheet says so in red under it.

Leave out what needs the code to make sense:

- File and line references.
- Internal step, component, or function names.
- Engineering terms, such as "native dropdown", "picklist", or "modal state".
- Review bookkeeping, such as a state removed as impossible.

Those belong in the PR body. The full sheet keeps its own section for impossible states.

> **Example (synthetic).** Bad: "The dry run step names the project types the admin left out, with a one-tap add for each. The status values step uses the app's own menu in place of native dropdowns. One state was removed as impossible: a jump back to status values after adding a type (`sync.py:180`)."
>
> Good: "After the admin connects the project tracker, the app can check every field to learn which ones hold due dates and owners. These shots show the Check Fields button, what the admin sees while the check runs, the result, and the new Field Check row in Settings where they can run it again."

## Step 3: Build the Quick Card

The quick card is one image. Every state goes in it, each with a title and a look-for line, under the summary. Never send the shots as separate files. The one exception is a motion clip: a still card cannot play it, so the card shows its key frames and the GIF goes out right after the card.

1. Write the card data as `<scratch>/card.json`, beside `shots/`.
2. Fill in `ref` (the PR), `status`, `title`, a plain `summary` of one to three sentences (see Write for a Designer), `viewport`, `source` (the before and after commits), `colorModes` (from the capture output), `beforeLabel` and `afterLabel` (the column names, such as `Before (main)` and `After (feat/attach)`), and `captured`. Then add the shots:
   - `screens`: one entry per changed screen, with `before` and `after` in each captured mode. Leave `before` out for a new screen.
   - `guides`: one entry per guide shot set, as `{ "label", "lookFor", "guide", "rows" }`. `guide` names what the blue line marks, such as "Middle of the zoom control (.file-zoom)"; the card draws it as a legend, since a label in the shot would cover the controls. `rows` stacks the shots in one column, in this order, each with its `label` and `src`: `Before (light)`, `After (light)`, then `Before (dark)` and `After (dark)` when the app ships dark. The eye then moves only down the line.
   - `motion`: one entry per recorded clip, as `{ "label", "lookFor", "clip", "strips", "closeUp" }`. `clip` is the GIF, `strips` maps each captured mode to its strip PNG, and `closeUp` holds the close-up's `clip` and `strips` (leave it out when there is none). The card shows the strips and names the GIFs.
   - `states`: every other state from the inventory, as `{ "label", "lookFor", "light", "dark" }`. They render as a grid, `columns` across (default 2; use 3 for small crops, 1 for wide screens).

   Every screen and state has a `lookFor` line that names the element and the change, for example "The paperclip button left of Send, and the 1 badge on it after a file is added." Then run `fill.mjs` with `assets/card.html` to make `<scratch>/card.html`.
3. Render it:

   ```bash
   node <skill>/scripts/capture.mjs --url <scratch>/card.html --out <scratch> --name card --selector .card --margin 0 --card --theme light --viewport 1300x900
   ```

   `--margin 0` belongs here because this crop is the composed card, not a product screen.

   `--card` holds the card to a height a chat app can show inline: at most twice its width, and never over 3000 px. The 2400 px wide card stops at 3000 px. A taller card is refused, no file is written, and the material becomes the full sheet (Step 4). Never split a refused card into several images.

4. Send `card-1300x900-light.png`, and then each GIF a `motion` entry names, and nothing else, inline (`SendUserFile` on the desktop, or an attachment in a chat channel). Pass no `display: "render"` to `SendUserFile`, since that opens a side pane the reviewer did not ask for. Never open the card image in a browser: a browser is for published sheets only. It is 2x: 2400 pixels wide. Then post it on the PR (Put the Spec on the PR).

## Step 4: Build the Full Sheet

1. Write the sheet data as `<scratch>/sheet.json`, beside `shots/`, and run `fill.mjs` with `assets/sheet.html` and a `--title` of two to four words. The template has no doctype, `html`, `head`, or `body`, because the Artifact tool adds its own; do not add them.
2. The data's fields:
   - `ref`, `status`, `round`, `title`, `summary`, `viewport`, `source`, and `colorModes` from the capture output, which sets the theme columns and the footer note. Write the `summary` and every `lookFor` line as Write for a Designer says. Leave out `captured`: the bake sets it from the shot files' times.
   - `beforeLabel` and `afterLabel`: the column names for before and after. Name the real commits or branches, such as `Before (main @ 1a2b3c4)`; a sheet made after merge must not say "this branch".
   - `changes`: what changed since the last round. Round 1 leaves it empty.
   - `colors`: one row per changed colour per theme: `token`, `where` (the places it is used), `theme`, `surface` (what it sits on), `target` (the ratio it must meet: 4.5 for text, 3 for large text and icons, or the target the repo sets), and `before` and `after` (leave `before` out for a colour on a new element), each with a `text` colour, an opaque `ground` colour, and an optional see-through `tint` laid over the ground. The sheet computes every ratio from these values. Never type a ratio, and never read one off a screenshot. Leave it empty when no colour changed.
   - `zooms`: one entry per changed element: `label`, `lookFor`, and `before` and `after` crops in each captured mode. They show every captured pixel, so the change reads large. Guide shots go here too, with a `lookFor` that names what the blue line marks.
   - `beforeAfter`: each changed screen, before from `main` and after from the branch, each with a `lookFor` line. With zooms present, these are the context.
   - `motion`: one entry per recorded clip, as `{ "label", "lookFor", "clip", "themes", "closeUp" }`, with `closeUp` as `{ "clip", "themes" }`. Copy each `themes` from the capture output, since a close-up can have other modes than its clip; without one, the clip is labelled from the page's `colorModes`. The sheet plays each GIF inline, with a line that says which side is light and which is dark.
   - `interactive`: one entry per element whose states need a pointer or the keyboard: hover, press, focus, a drag target, a menu that opens. See Interactive States below. Leave it empty for a change a screenshot shows in full.
   - `states`: every state from the inventory, by screen, with its `source` label.
   - `checks`: one entry per `ui-inspect --json` report, each with a `screen` label added (the screen and state it checked), and a `reason` on each finding you keep on purpose. Set it to `null` or `[]` if ui-inspect did not run, so the sheet claims no check.
   - `removed`: each inventoried state removed as impossible, with `state`, `reason`, and the server `citation`. It renders on every round.
   - `parity`: one line per change, `matches` or `differs` with the reason. Fill it **only when the repo's instructions name a reference product to match**; otherwise leave it empty and the section does not render.
   - `options`: the options considered, one marked `recommended`, **only when there was a real choice**. Otherwise leave it empty.
   - `interactions`: keyboard, focus, and what each click does.
   - `notInScope`: what this change leaves out on purpose, and why.
   - `questions`: the open questions for the reviewer.
   - `findings`: a list of `{ level, area, text, fix, where }`, rendered as Findings, in the Order to Fix Them. design-audit fills it; a change review leaves it empty. The quick card takes the same field.

   Every list may be empty. Its section then does not render, so a sheet holds only what it has.
3. Bake it, so it shows in every Claude app, the phone app included:

   ```bash
   node <skill>/scripts/bake-sheet.mjs <scratch>/sheet.html <scratch>/sheet-baked.html
   ```

   The bake renders the sheet headless and writes static HTML: plain `<img>` tags with each shot inline as a data URI, no lazy loading, and one script, the shot viewer (`assets/viewer.js`). A click on a shot opens it fit to the screen. The side buttons and the arrow keys step through every shot in page order; a pinch, a double-click, or the zoom buttons zoom the image alone, and a drag or a scroll moves it. Where no script runs, every shot still shows, and a CSS `:target` rule opens it larger over the page. The capture time comes from the newest shot file on disk, never from typed text. It fails when the sheet throws while it renders, or when any image source is relative or any other script remains. When the baked page passes 12 MB it stops and asks for asset URLs: upload the shots with the Artifact tool (`asset: true`, `file_paths`), write a JSON map of each shot path to the `url` the result gives, and bake again with `--assets <map.json>`.
4. Check the baked sheet at phone width before you publish it: `node <skill>/scripts/capture.mjs --url <scratch>/sheet-baked.html --out <scratch> --name sheet-check --viewport 390x844 --full-page --theme light`. Every shot must show in that image.
5. Publish `<scratch>/sheet-baked.html` with the Artifact tool (`icon`: `layout` on the first publish), with no `files`.
6. Each later round, bake again and republish **the same file path** so the URL stays the same. Put the URL in the PR body the first time.
7. Right after each publish, close the app's artifact pane: call `mcp__ccd_view__close_pane` with pane `artifact`. On the Claude desktop app a publish opens that pane by itself, even when no editor tool touched the `.html`. Skip this step when the open mode is `app-pane`, or where the session has no such tool or is not on screen.
8. Right after each publish, run `<skill>/scripts/open-sheet.sh <artifact URL>`. By default it opens nothing. A reviewer who wants a browser tab sets a mode, and the script then opens the sheet on the first publish only. A republish to the same URL opens nothing, because the tab already open shows the new version on reload. The script remembers each URL it opened on this machine, so run it every round. It always prints the link, and the link always goes in the reply. The mode comes from `--mode`, else the `DESIGN_SPEC_OPEN` environment variable, else `none`:

   | Mode | Opens |
   |---|---|
   | `auto` | `browser-background`. |
   | `browser-background` | The default browser, left behind the app in use (`open -g`). |
   | `browser-foreground` | The default browser, brought to the front. |
   | `app-pane` | Nothing: the desktop app's artifact pane shows it, so step 7 leaves the pane open. |
   | `none` (default) | Nothing: the link in the reply is enough. |

   Off macOS, every mode only prints the link. Set the default for a machine in the session environment, for example `"env": {"DESIGN_SPEC_OPEN": "browser-foreground"}` in Claude Code's `settings.json`.

### Interactive States

A shot cannot show what happens under the pointer. For such a change, rebuild the element in HTML and CSS over a real 2x shot of its screen. The sheet then shows it twice: live, so the reviewer can hover, press, and tab to it in each mode, and frozen once per state, side by side, so the states compare at a glance and `capture.mjs` can shoot them.

Each `interactive` entry:

```json
{
  "label": "Caption buttons",
  "lookFor": "Close turns red with a white glyph on hover.",
  "standIn": "What on the page is a stand-in, and what the real platform adds that a page cannot show.",
  "width": 720, "height": 64,
  "background": { "light": "shots/bar-bare-light.png", "dark": "shots/bar-bare-dark.png" },
  "overlay": { "html": "<div class=\"caption\">...</div>", "css": ".cap:hover, .cap.is-hover { ... }" },
  "states": [{ "name": "Hover Close", "target": ".close", "mode": "hover" }]
}
```

- **Background.** Capture the screen without the element, or with it at rest, at `width` by `height` CSS pixels (2x on disk), in each mode the app ships.
- **Overlay.** Place it absolutely within the stage. Use the product's own markup and CSS where they can run in a page, and a stand-in only where they cannot, such as controls the operating system draws. The stage carries `light` or `dark` as a class for theme rules. The CSS is scoped to its entry.
- **States.** Write each state rule twice in one selector: the real pseudo-class and its class, as `:hover, .is-hover`, `:active, .is-press`, and `:focus-visible, .is-focus`. A frozen copy adds the class to every element its `target` matches, and it is inert: it takes neither the pointer nor keyboard focus, so only the live row reacts.
- **Say what is not real.** Fill `standIn` every time. The reviewer must know which pixels are the product and which the page drew.
- The overlay HTML and CSS go in the `.json` data like every other field, through `fill.mjs`. Never write the filled `.html` with the Write tool.

## Step 5: Check Before Sending

Read `references/critique.md` and check the rendered card or sheet against it. Judge the images, not the code. Then do the completeness check:

- Count the states in the inventory. Every one is in the material, or it was removed as impossible with its server citation.
- Every image has a screen, state, and theme label.
- A quick card is one image that holds every state. No state is sent as a separate file, except the GIFs its motion entries name.
- Every motion clip loops without a jump, both modes move in step, and its look-for line says what moves and how it ends.
- Every before and after pair and every zoom says what to look for, naming the element and the change, and says so when a part is meant to stay the same.
- Every changed colour is a row in `colors`, with its target.
- Capture the filled sheet with `capture.mjs` and read its output: `pageErrors` must be empty. A sheet that throws stops rendering partway, and nothing else flags it.
- Run `ui-inspect` on the filled sheet itself with `--ignore .sample --ignore .stage`. The colour samples show failing colours on purpose, and an interactive stage is the product's own screen, checked on its own.
- The summary fits three lines: no red "runs N lines" note under it on the card or the desktop-width sheet.
- Every frozen interactive state renders with no red "matched nothing" line, and the stand-in note says what the page cannot show.
- Nothing claims a check that did not run. If a state could only be captured in the browser pane, or a fixture stood in for the server, the material says so.

Fix what fails, re-render, and check again. Then send it.

## Put the Spec on the PR

A UI PR carries its design spec on the PR. Send the material where the reviewer reads it, and also post it as a PR comment, each round. Mention no one in the comment.

- **Quick card.** `gh` cannot attach an image to a comment. Commit the card PNG to an orphan `design-specs` branch in the PR's repo, at `pr-<n>/card.png`, one folder per PR. That branch never merges. Embed the image by its commit-pinned blob URL, `https://github.com/<owner>/<repo>/blob/<sha>/pr-<n>/card.png?raw=true`, so a later round never changes an earlier comment. The image has the repo's access, so a private repo's card stays private. On a public repo, the branch and the comment publish the card to everyone, and a pinned commit stays reachable after a force-push. There, post the image only when every state in it uses a fixture. Otherwise post the comment without the image. Before you post, check that the file is at that commit: `gh api "repos/<owner>/<repo>/contents/pr-<n>/card.png?ref=<sha>"`.
- **Motion.** Commit each GIF beside the card, at `pr-<n>/<name>.gif`, and embed it by its commit-pinned blob URL, under the card. On a public repo, commit and embed a clip only when every frame of it uses a fixture; otherwise leave it out of the comment. GitHub plays a GIF from that URL and not an MP4, so the MP4 is for a chat that plays video.
- **Full sheet.** The comment links the sheet's Artifact URL, the same URL as in the PR body.

The comment names the before and after commits and says when the data is made up.

## Files

| File | Purpose |
|---|---|
| `scripts/capture.mjs` | Headless capture: fixed viewports, 2x or 4x, the colour modes the app ships, crop, measured guide lines, broken-image and page-error report. |
| `scripts/capture-motion.mjs` | Motion capture: steps a page through time, records each colour mode the app ships, and builds a GIF, an MP4, key-frame strips, and an optional close-up with ffmpeg. |
| `scripts/fill.mjs` | Fills a template's JSON block from a data file through the shell, so no editor tool writes the `.html`. |
| `scripts/bake-sheet.mjs` | Renders a filled sheet headless into static HTML with every shot inline and no script but the viewer, and fails a sheet that is not self-contained. |
| `assets/viewer.js` | The shot viewer the bake adds to a sheet: step through every shot, fit to the screen, zoom, and pan. |
| `scripts/lib/sheet-check.mjs` | The self-contained check `bake-sheet.mjs` runs: no relative image, lazy load, or script in the content. |
| `scripts/open-sheet.sh` | Opens a published sheet once per URL by the reviewer's chosen mode, and always prints its link. |
| `scripts/lib/color-modes.mjs` | Finds the colour modes a page ships and how to reach each one, shared with `ui-inspect`. |
| `scripts/lib/png.mjs` | Decodes Chrome's PNG screenshots outside the page, for the colour-mode check and `ui-inspect`. |
| `scripts/lib/page.mjs` | Viewports, themes, and page setup, shared with `ui-inspect` so both see the same page. |
| `scripts/lib/launch-browser.mjs` | Picks the browser, retries once with `--no-sandbox` where a Linux host blocks the sandbox, and retries once with a fresh profile when Chrome hangs at start. |
| `scripts/lib/playwright-chromium.mjs` | Finds a Chromium that Playwright downloaded, for hosts with no installed Chrome. |
| `scripts/lib/cdp.mjs` | Zero-dependency Chrome DevTools Protocol client, vendored from taste-skill (MIT); see `scripts/lib/UPSTREAM`. |
| `assets/card.html` | Quick card template, data-driven from its JSON block. |
| `assets/sheet.html` | Full sheet template for the Artifact, light and dark, phone-width safe. |
| `references/critique.md` | How to check the material before it goes out, and the round log. |
| `references/fixtures.md` | How to drive a page into a fixture state, including behind a sign-in. |
