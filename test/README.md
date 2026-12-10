# jsroll test suite

Real-browser regression tests (Playwright + Node's built-in `node:test`),
covering the cases in `REGRESSION_PLAN.md`. See `../AUDIT.md` for what these
tests found.

## Why a real browser

`src/jsroll.ui.grid.js` depends on `contentEditable`,
`document.execCommand('insertBrOnReturn')`, real `focusin`/`focusout`
bubbling, and the Range/Selection API. jsdom does not implement these
faithfully, so tests drive real Chromium via Playwright instead of mocking
the DOM. Tests load the actual, unminified files under `src/` — the same
ones documented in the top-level `README.md`'s `<script>` order — not the
minified `build/` bundles, so failures point at real source lines.

## Setup

```
npm install   # installs playwright + downloads its browser binaries
```

(Playwright's `npx playwright install chromium` may be required separately
the first time, depending on your environment.)

## Run

```
npm test
```

or run a single file directly:

```
node --test test/grid/dependency-tracking.spec.js
```

## Layout

- `fixtures/*.html` — minimal pages that load `src/*.js` and expose small
  helper functions (`buildGrid`, `editCell`, `getCellHTML`, ...) that drive
  the grid the way a real user would (dispatching real `focusin`/`innerHTML`/
  `focusout`), plus a couple of internals-inspection helpers
  (`hasCellRef`/`hasCellDepend`) used to isolate bugs from each other.
- `support/browser.js` — shared Playwright page loader (`withPage(fixture, fn)`)
  used by every spec file.
- `dao/`, `grid/`, `tpl/` — the actual `*.spec.js` test files, one area each.

## A note on "documents BUG-N" tests

Several tests assert on the framework's *actual current* (buggy) behavior
rather than the behavior a user would expect — this is intentional: they're
regression tests, meant to catch any further change in behavior, and they
double as an executable specification of the bugs described in
`../AUDIT.md`. Each such test says so in a comment, and where practical
includes the "correct" assertion commented out, ready to swap in once the
underlying bug in `src/jsroll.ui.grid.js` / `src/jsroll.dao.js` is fixed.
