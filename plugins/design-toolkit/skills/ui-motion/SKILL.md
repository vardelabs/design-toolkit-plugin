---
name: ui-motion
description: Rules for motion and interaction in application UI (dashboards, settings, forms, menus, popovers, tooltips, dialogs, drawers, toasts, drag and swipe). Decides whether an element animates at all, then sets its easing, duration, spring, press state, transform origin, and tooltip timing, and reviews motion code as a Before, After, Why table. Adapted from Emil Kowalski's emil-design-eng skill. Use when building or reviewing how an app component moves or answers a press, hover, or drag, or on "should this animate", "make this feel snappier", "review the animations", "the popover feels wrong". Do NOT use for marketing-page motion (that is site-taste's references/motion.md), for recording a clip of motion (design-spec), or for an audit of a whole screen (design-audit).
---

# UI Motion

Motion in an app is feedback, not decoration. A user sees the same menu, toggle, and tooltip many times a day, so each animation costs a little time every time. This skill decides first whether an element moves at all, and only then how.

`../site-taste/references/motion.md` is the home of the rules that app and marketing motion share. Read its sections 2, 3, and 6 first: the four questions, the easing tokens, and reduced motion and performance. This skill adds what an app needs on top of them.

## 1. Decide Whether It Animates

Answer motion.md's four questions. In an app, the first question decides most cases:

| How often the user sees it | Decision |
|---|---|
| Hundreds of times a day: a keyboard shortcut, a command palette, a list moved by arrow keys | No animation |
| Tens of times a day: hover, a list selection, a tab switch | Remove it, or keep it very short and small |
| Some times a day: a dialog, a drawer, a toast, a dropdown | A standard animation |
| Rarely or once: onboarding, a first success, an empty state filled for the first time | It can take more time |

- **Never animate an action the keyboard starts.** The user repeats it many times, and motion makes the response feel late. This covers what the action opens, moves, or changes. The press feedback on the control itself (section 4) is not part of this rule: it does not delay the response.
- **Each animation states its purpose:** it shows where something came from, it confirms an action, it prevents a jarring change, or it shows a change of state. "It looks good" is not a purpose in an app.

## 2. Easing and Duration

Use motion.md's `--ease-out` for enter and exit, and its `--ease-in-out` for movement on screen. Do not make a second set of curves. A drawer or sheet that slides from an edge can use one more curve, which settles like a native sheet:

```css
:root { --ease-drawer: cubic-bezier(0.32, 0.72, 0, 1); }
```

On an app screen, this table sets the durations in place of motion.md's fourth question:

| Element | Duration |
|---|---|
| Press feedback | 100 to 160ms |
| Tooltip, small popover | 125 to 200ms |
| Dropdown, select, menu | 150 to 250ms |
| Dialog, drawer, sheet | 200 to 500ms |
| Toast | up to 400ms |

- Keep every other UI animation under 300ms. A 180ms select feels faster than a 400ms select, and the load time behind it does not change.
- Make the exit faster than the enter, for example 250ms in and 200ms out.
- **Asymmetric timing:** slow where the user decides, fast where the system answers. A hold to confirm fills over about 2s `linear`; on release it snaps back in about 200ms `--ease-out`.
- `ease-in` makes a dropdown feel slower than `ease-out` at the same duration, because it delays the first frames, which the eye watches most closely.

## 3. Springs

A spring has no fixed duration. It settles from physical values and keeps its velocity when interrupted, so it reverses smoothly when the user changes their mind.

Use a spring for:

- A drag with momentum, and a release after a drag.
- A gesture that the user can interrupt halfway.
- Decoration that follows the pointer. Pass the pointer value through a spring (`useSpring` in Motion) so the element lags a little; tied directly to the pointer, it feels mechanical. Leave it out of data a user reads, such as a chart in a finance app.

Configure a spring in one of two ways:

```js
{ type: "spring", duration: 0.5, bounce: 0.2 }          // perceived duration and bounce: easier to tune
{ type: "spring", mass: 1, stiffness: 100, damping: 10 } // physical values: more control
```

Keep `bounce` at 0 for most UI. Use 0.1 to 0.3 only for drag to dismiss and playful elements. design-audit's `bounce-easing` rule flags bounce in CSS.

## 4. Components

- **Press state.** Every pressable element scales to 0.95 to 0.98 on `:active`, within the press duration in section 2. The scale also shrinks the label and icon, which is correct. motion.md's Press and hover recipe holds the CSS, including the `(hover: hover)` gate.
- **Never enter from `scale(0)`.** Start at 0.95 or more, together with `opacity: 0`. design-audit's `scale-zero` rule flags it.
- **Popovers open from their trigger.** Set `transform-origin` to the trigger's side. A headless library often gives the value as a variable, such as Base UI's `var(--transform-origin)`. A centred dialog is the one exception: it is not anchored to a trigger, so it scales from its centre.
- **Tooltips wait once.** The first tooltip waits before it opens, so a pointer that passes over does not open it. When one tooltip is open, the next tooltip in the group opens at once with no animation. With Base UI's state attributes:

  ```css
  .tooltip { transition: opacity 125ms var(--ease-out); transform-origin: var(--transform-origin); }
  .tooltip[data-starting-style], .tooltip[data-ending-style] { opacity: 0; }
  @media (prefers-reduced-motion: no-preference) {
    .tooltip { transition: transform 125ms var(--ease-out), opacity 125ms var(--ease-out); }
    .tooltip[data-starting-style], .tooltip[data-ending-style] { transform: scale(0.97); }
  }
  .tooltip[data-instant] { transition-duration: 0ms; }
  ```

- **Transitions, not keyframes, for UI the user can trigger quickly.** A transition retargets from where it is. A keyframe animation starts again from zero. Toasts added in a burst and states toggled fast need transitions.
- **Enter states with `@starting-style`.** It sets the first frame of an element that has just mounted, with no JavaScript. Where the target browsers do not support it, set a `data-mounted` attribute after the first render.
- **Move by percent.** `translateY(100%)` moves an element by its own height, so a drawer or toast hides fully at any size.
- **Blur hides a poor crossfade.** When two states crossfade and the eye sees two objects, add `filter: blur(2px)` during the change. Keep blur under 20px; heavy blur is slow, most of all in Safari.
- **Clip-path for fills and highlights.** `clip-path: inset(...)` animates on the compositor:
  - Hold to confirm: an overlay goes from `inset(0 100% 0 0)` to `inset(0)` with the timing in section 2.
  - Tab highlight: a copy of the tab row in the active colours, clipped to the active tab. Animate the clip when the tab changes, so the colour moves with the highlight. The copy is for the eye only: mark it `inert` and `aria-hidden="true"`, so it adds no tab stop and no second set of tabs for a screen reader.
- **Stagger.** When a group that section 1 lets animate enters together, delay each one 30 to 80ms after the one before, with delays that are not all equal. Never block input while a stagger plays.
- **Match the product.** A dense, professional tool wants short, crisp motion. A playful product can be softer and slower. Choose one character for the whole product.

## 5. Gestures

- **Dismiss by velocity.** A quick flick dismisses, even when it is short. Measure the speed over the last moves before release (about the last 100ms), not the average over the whole drag, because a slow drag can end in a fast flick. When that speed is above about 0.11 px/ms in the dismiss direction, dismiss. Do not require a fixed distance only.
- **Damp past the edge.** When the user drags past a boundary, the element moves less the further they drag. It does not stop dead.
- **Capture the pointer** when a drag starts (`setPointerCapture`), so the drag continues when the pointer leaves the element.
- **One pointer per drag.** Ignore more touch points after the drag starts, or the element jumps to the second finger.

## 6. Performance

motion.md section 6 holds the shared rules: animate only `transform`, `opacity`, and `clip-path`, and set the transform on the element that moves, not through a variable on its parent. For apps, add these:

- **CSS stays smooth under load.** A CSS animation of `transform` or `opacity` runs on the compositor. An animation driven by `requestAnimationFrame` drops frames when the page is loading or a script runs. Use CSS for a fixed animation, and JavaScript for one that is dynamic or interruptible.
- **Motion library.** From `motion` 14.2, the `x`, `y`, `scale`, and `rotate` shorthands are hardware accelerated on HTML elements. On older versions, pass a full `transform` string. Layout animations (`layout`, `layoutId`), `onUpdate`, `transformTemplate`, drag momentum, and values driven each frame by a motion value run on the main thread in every version.
- **Web Animations API.** `element.animate()` gives JavaScript control with compositor performance and no library.

## 7. Check the Motion

- Play each animation at two to five times its duration, or step through it in the browser's Animations panel. Look for two states seen at once in a crossfade, an abrupt start or stop, the wrong transform origin, and properties out of step.
- Test touch gestures on a real phone.
- Look at the motion again the next day, with fresh eyes.
- For review material, record the motion with design-spec's `capture-motion.mjs`, and show press and hover with its Interactive States.

## Review Format

Report each finding as a row in one table. One row is one issue, so the fix reads across the row:

| Before | After | Why |
|---|---|---|
| `transition: all 300ms` | `transition: transform 200ms var(--ease-out)` | Name the properties; `all` animates what you did not intend. |
| `transform: scale(0)` on enter | `transform: scale(0.95); opacity: 0` | An element that grows from nothing looks like it comes from nowhere. |
| `ease-in` on a dropdown | `var(--ease-out)` | `ease-in` delays the first frames and feels slow. |
| No `:active` style on a button | `transform: scale(0.97)` on `:active` | A press needs an answer the user can see. |
| `transform-origin: center` on a popover | `transform-origin: var(--transform-origin)` | A popover opens from its trigger; only a dialog stays centred. |
| Open animation on the command palette | No animation | The keyboard opens it many times a day. |

Give a location with each Before (`file:line`). Leave out a row for motion that passes.

## Checklist

| Issue | Fix |
|---|---|
| Animation on an action the keyboard starts | Remove it. |
| `transition: all`, `ease-in`, entry from `scale(0)` | design-audit's `transition-all`, `ease-in`, and `scale-zero` rules; fix as above. |
| UI animation over 300ms that is not a dialog, drawer, sheet, or toast | Bring it to 150 to 250ms. |
| Exit as slow as enter | Make the exit faster. |
| Popover scales from its centre | Set the origin to its trigger. |
| Every tooltip waits | Open the next tooltip at once while one is open. |
| Keyframes on an element the user triggers quickly | Use a transition. |
| Hover animation with no `(hover: hover) and (pointer: fine)` gate | Gate it as motion.md's Press and hover recipe does. |
| Motion `x` or `y` under load on a version before 14.2 | Upgrade, or pass `transform`. |
| A group with an entrance animation moves as one block | Stagger it 30 to 80ms. A group the keyboard brings in, or one under reduced motion, stays still. |
| Swipe that needs a long drag | Dismiss on velocity too. |

## Files

| File | Purpose |
|---|---|
| `LICENSE` | The MIT notice for the upstream skill. |
| `UPSTREAM` | The pinned upstream commit, and what was taken, changed, and left out. |
