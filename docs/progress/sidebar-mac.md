# Sidebar split on Mac: section scrolling/dragging

Goal: a user on a Mac (browser unknown) reports only the "big bar" moves, the per-section bars don't. Find which reading is true from the real DOM, prove whether sidebar-split causes it, fix in features/sidebar-split, test, PR, merge, patch release, live in the `web` profile, confirm with a screenshot.

## Findings

- Reading (b). DSH was updated 2026-12-02 to 0.2.2-rc.5: the nav's parent is now `scrollArea`, a grid scroll viewport (`8px max-content 2px max-content`) that scrolls the panel list away; Workspaces is `max-height: 100cqh`; a JS wheel hand-off on the viewport sends wheels outside the workspaces to the viewport then the workspaces; `@container scroll-state(scrollable: bottom)` makes the workspaces list `overflow-y: hidden` until the viewport is at its end (Chromium; WebKit ignores it).
- 0.2.0 split became inert: total = nav + full-height region, so the list cap never applied; the sash was auto-placed into the 4 px gutter cell (20x8 at x=-4); rail detection read `_collapsed` on the viewport, which now sits on the sidebar root two levels up.
- Feature on vs off (features.json intercepted): same numbers in WebKit and Chromium. Wheel over the list or the workspaces moves only the viewport (the "big bar"); in Chromium dragging the workspaces scrollbar does nothing.

## Fix (branch fix/sidebar-split-grid)

- Split mode sets the grid rows (8px, auto, auto, minmax(0,1fr)), sash row 3 col 2, region row 4 + `container-type: size` (DSH's 100cqh = the pane).
- Wheel over a capped list stops propagating at the list (passive), so DSH's hand-off doesn't take it.
- Rail detected on the chain from the viewport up to the slot wrapper; class changes observed on that chain.
- Tests: 3 new unit tests (fail on 0.2.0, pass now). Repro after fix: both engines, wheel per pane, scrollbar drags, sash both ways, rail round trip, phone drawer.

## Tooling notes

- WebKit: Playwright's webkit-2388 needs gstreamer etc.; debs extracted into `.tmp/wklibs`, launched through `.tmp/wk-run.sh` (no system install).
- Scripts: `.tmp/interact.mjs <engine> on|off <height> [tag]` (CLIENT_OVERRIDE=client.js swaps our module into DSH's combo bundle), `.tmp/layouts.mjs` (rail, phone).

## Next

- Commit, PR, CI, merge, tag v0.2.1, publish, `dsh_plugin_update.sh @soffits/dsh-web-tweaks 0.2.1`, live screenshot.
