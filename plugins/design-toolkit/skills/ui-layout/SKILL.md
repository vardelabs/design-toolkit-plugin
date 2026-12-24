---
name: ui-layout
description: Rules for building application screens (dashboards, settings, forms, tables, lists, detail pages, dialogs) so they stay minimal and easy to use. Sets one dominant element, what data earns a place, grouping, where controls sit, clickable rows, long lists, loading and empty states, dialogs, and tabs and filters in the URL. Use BEFORE writing the markup for a new or changed app screen, on "build a settings page", "add a table", "this screen is too busy", "simplify this page", and when reviewing how an app screen is laid out. Do NOT use for marketing pages (site-taste), for the wording of a string (clean-copy), for how something moves (ui-motion), for measured faults (ui-inspect), or for an audit of a whole screen (design-audit).
---

# UI Layout

A generated app screen usually fails by addition: a stat row nobody acts on, a caption under each heading, a border around each group. Start with the least that lets the user do the task, and make each addition earn its place.

The repo's `DESIGN.md` and brand guide win over this skill. If a brand uses uppercase labels, glows, or cards on purpose, follow the brand.

## Before the Markup

Write three lines in your working notes:

1. **Task:** what the user came to this screen to do.
2. **Dominant element:** the one thing they should see first. It serves the task.
3. **Text:** each string the screen will show besides data. Run `design-toolkit:clean-copy` on this list before it becomes markup. A string that is never written needs no review.

Then open a sibling screen in the same app. Reuse its page container, components, and control sizes.

## What Earns a Place

- **Show data the user can act on.** Leave out counts, timestamps, stat tiles, and share bars that change no decision. If you cannot name the decision, leave it out.
- **Use a badge for an exception.** A row in its normal state has no badge.
- **Use colour for meaning.** State, selection, and the primary action take colour. Decoration does not.
- **Use an icon that names its action or object.** Do not use sparkles as a general sign for "smart" or "new".
- **Separate groups with space first.** Add a border only when space and alignment do not show the group. Never put a bordered box inside another.
- **Hide a section that does not apply.** Show an empty state only when the user can fill it, with the action that fills it.
- **Show a logo beside a brand or integration name.** When the logo stands alone, give it an accessible name, and use it alone only where the user already knows the mark.

## Layout

- **One dominant element per view, and one filled primary button.** Other actions are quieter. A dialog is its own view.
- **Group by distance.** Related items sit close. The gap between groups is clearly larger than any gap inside one.
- **Put a control next to what it changes.** A filter sits on its table, not in the page header.
- **Keep the main content in the first screen** at 1280x800, and check it at 400px wide.
- **Use the available width** before you wrap or truncate. Running text keeps its line length limit.
- **Give sibling controls one size,** and align their edges exactly.
- **Nothing shifts.** Reserve the space for loading, hover, selected, and error states. Do not change font weight on selection, because the text changes width.

## Behavior

- **The whole row is the target** when a row opens something. Show that before hover, for example with a chevron. Use one real link or button stretched over the row, so the keyboard and a new tab work, and keep the row's other controls separately clickable.
- **Summary first.** Cap a long list and end it with a control that shows more. Use the app's own paging or virtual list where it has one.
- **One loading state.** Use one skeleton that matches the final layout. Do not follow it with a second skeleton or a spinner, and do not show the empty state until the load has finished.
- **Never open a dialog from a dialog.** Use a step inside the same dialog, an inline confirmation, or a page.
- **Keep tabs, filters, sort, and search in the URL,** so a view survives a refresh and can be shared. Keep personal data and secrets out of the URL.

## Consistency

- **Use the existing component.** If it does not fit, extend it. Do not write a second one.
- **Apply a change to every sibling screen,** or name the ones you left and why.
- **Set literal machine text in monospace:** code, commands, and IDs. Labels, menu options, and headings use the text face, unless the app's theme says otherwise.

## The Removal Pass

Do this on the rendered screen, before you report the work as done. It covers what this task added or changed. For anything else on the screen, report the problem and leave the element. When the task is only to show or review a screen, report and change nothing.

1. List each visible string and element that is not data. For each, ask what the user could not do without it. Delete it when there is no answer, unless it is on `clean-copy`'s Never Cut list.
2. Run the linter on the changed files and clear or justify each `secondary-text`, `text-separator`, and `card-inception` finding:

   ```bash
   node <design-audit>/scripts/lint.mjs <changed files>
   ```

3. Cover the dominant element with your hand. If the screen still looks the same, there was no dominant element.
4. Load the screen slowly, empty, and with long data. Nothing jumps, and no empty state flashes.
5. Run `design-toolkit:ui-inspect` for the measured faults.

In a review, report each problem as `screen, element: problem, fix`, with the largest first. Do not list what passes.
