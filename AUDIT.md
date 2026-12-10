# jsroll audit — grid formula engine & DAO queue

> **Статус (обновление): BUG-1…BUG-4 исправлены в `src/` и пересобраны в `build/`.**
> - BUG-1: `calc()` вызывает формулу с `this` = ячейка; `this.cellValue(r,c)` возвращает *значение* ячейки и регистрирует зависимость (`table` и `cell` доступны в формуле по имени).
> - BUG-2: `refless()`/`depend()` работают с элементом ячейки; `ref` удаляется как JS-свойство. Добавлена защита от циклов: цепочка пересчёта (`chain`), цикл показывается как `#CYCLE!`; ссылка на несуществующую ячейку — `#REF!`; текст ошибки выводится через `textContent`.
> - BUG-3: очередь `IDBmodel.processing` хранит флаг `__running__`; следующая задача ждёт завершения текущей, исключение в задаче не блокирует очередь.
> - BUG-4: стиль тегов `tpl()` определяется тем, какой из них встречается первым (`<% %>` — внешний уровень, `{% %}` — вложенный); многострочные блоки теперь распознаются.
> Тесты, фиксировавшие баги (REG-003c, 004, 005/006, 013, 002g), переписаны под правильное поведение; добавлены REG-002h/i, 003d/e, 007/008/011 (с `cellValue`), 013b, 016, 017.
> `npm run test:jsdom` запускает набор без Chromium (jsdom); `npm test` — в настоящем браузере через Playwright.
> Ограничение: ключи зависимостей хранятся как «строка:столбец», при вставке/удалении строк они не сдвигаются; `formula` исполняется через `eval` — не загружайте формулы из недоверенных источников.


Scope: `src/jsroll.ui.grid.js` (editable grid / formula dependency engine),
`src/jsroll.dao.js` (`IDBmodel.__processing__` queue), and `src/jsroll.js`'s
`tpl()` template compiler, following up on the partial regression catalog
left in `test/` (`REGRESSION_PLAN.md` + several loose `REG-0NN-*.md` notes,
mostly comment-only `.spec.js` stubs, no way to actually run any of it).

All findings below are backed by a real, runnable test in `test/`, driven
against a real Chromium instance via Playwright rather than mocks — see
`test/README.md` for how to run them. This audit originally documented the
pre-fix behavior. The fixes now live in `src/`, and the current behavior is
covered by passing tests; the BUG sections below are retained as history, not
as a description of the current implementation.

## BUG-1 (critical): `this.cellValue(...)` is unreachable inside any formula

**Where:** `calc()` in `src/jsroll.ui.grid.js`.

```js
var calc = function(table) {
    refless.call(this, table);
    var formula = this.ui.attr('formula');
    if (formula) {
        var fn = function () { return eval(formula); };
        try { this.innerHTML = fn.call(table); } catch(e) { this.innerHTML = e.message; }
    }
    depend.call(this, table);
};
```

`fn.call(table)` means `this` inside the formula's `eval()` is the grid
`<table>` element. But `cellValue()` — the only documented-in-code API a
formula has for referencing another cell *and* registering a dependency edge
— is attached as `this.cellValue` inside `calkedCell.focus`, where `this` is
the **cell being focused**, never the table:

```js
focus: function (table) {
    if (!this.cellValue) this.cellValue = function (rowIndex, cellIndex) { ... };
    ...
```

The table object never receives a `.cellValue` method. Consequently, no
formula can ever successfully call `this.cellValue(...)`; it always throws
`TypeError: this.cellValue is not a function`, which `calc()`'s own
`try/catch` then writes into the cell as its displayed content.

**Effect:** the entire `.ref` / `.depend` dependency-graph mechanism the
grid's own private helpers (`refless`, `depend`) are built around can never
be populated through normal use. There is no code path — clicking, typing,
tabbing through cells as a real user would — that ever creates a `.ref` or
`.depend` entry.

**Corroboration already in the repo:** `examples/grid/index.html` (the one
shipped, "working" grid demo) does not use `cellValue()` at all. It defines
its own global `REF('A1')` helper built on `table.cell(row, col, true)`
directly, and its own code comment says so explicitly:

> "In the current `grid()` implementation, the formula dependency graph is
> only populated when entering edit mode of a 'journal' cell and is not used
> in regular table editing — i.e., the library itself does not guarantee
> automatic recalculation of cell B (referencing cell A) when A changes."

and implements a manual, unconditional `recalcAll()` on every cell blur as a
workaround, rather than relying on the grid's own recalculation.

**Tests:** `test/grid/dependency-tracking.spec.js` — REG-004, REG-004b,
REG-007, REG-008/REG-012, REG-011.

## BUG-2 (critical): `refless()` and `depend()` fetch cell *content*, not the cell element, so cleanup and recalculation both silently no-op

**Where:** both helpers in `src/jsroll.ui.grid.js`:

```js
var refless = function(table) {
    if (this.hasOwnProperty('ref')) {
        for (var x in this.ref) if (Object.prototype.hasOwnProperty.call(this.ref,x)) {
            var idx = x.split(':'), ref = table.cell(idx[0],idx[1],true);   // <-- asContent=true
            if (ref && ref.hasOwnProperty('depend')) delete ref.depend[this.parentNode.rowIndex+':'+this.cellIndex];
        }
        this.removeAttribute('ref');
    }
};
var depend = function(table) {
    if (this.hasOwnProperty('depend')) {
        for (var x in this.depend) if (Object.prototype.hasOwnProperty.call(this.depend,x)) {
            idx = x.split(':');
            ref = table.cell(idx[0],idx[1],true);   // <-- asContent=true
            (function (target) { setTimeout(function () { calc.call(target, table); }, 0); })(ref);
        }
    }
};
```

`table.cell(row, col, true)`'s third argument is `asContent` — it makes
`table.cell()` return `QueryParam(cell.innerHTML)` (a plain string/number)
instead of the cell's DOM element. Both helpers need the *element* (to read
`.depend`, or to call `calc.call(element, table)` on it) but pass `true`
anyway, likely copy-pasted from the one place in the file where `asContent`
*is* correct (`REF()`-style one-shot reads).

Consequences, once dependency edges exist at all (see BUG-1 — this bug is
only reachable by seeding `.ref` / `.depend` by hand, which the tests do):

- **`refless()` never cleans up.** `ref` is a primitive; `ref.hasOwnProperty('depend')`
  is always `false`, so the `delete ref.depend[...]` line never runs. Stale
  dependency edges accumulate forever on cells that are no longer actually
  referenced by anything.
- **`depend()` never successfully recalculates a dependent.** `target` is a
  primitive, not an element; `calc.call(target, table)` immediately throws
  (`this.ui` is `undefined` on a primitive) inside a `setTimeout` callback —
  an *uncaught* page error, silently swallowing the intended recalculation.

**Tests:**
`test/grid/dependency-cleanup.spec.js` — REG-005/REG-014, REG-006/REG-015
(isolates `refless()`'s cleanup failure by seeding a `.ref`/`.depend` edge
directly, bypassing BUG-1).
`test/grid/cycle-safety.spec.js` — REG-013 (the same bug is why a circular
dependency happens to fail fast with an uncaught `TypeError` rather than
genuinely cycling — see the note in that spec).

## BUG-3 (moderate): `IDBmodel.__processing__` queue can run two tasks concurrently

Violates `docs/KNOWN-CONTRACTS.md`'s DAO contract directly: "processing acts
as an async queue **lock**" — the point of the lock is precisely to prevent
what this bug allows.


**Where:** `src/jsroll.dao.js`:

```js
get processing() {
    var fn = this.__processing__.length ? this.__processing__.shift() : false;
    return fn ? fn.call(this) : false;
},
set processing(fn) {
    this.__processing__.push(fn);
    if (this.__processing__.length === 1) return this.processing;
}
```

A task is removed from `__processing__` (via `shift()`) *before* it runs, so
the array is empty for the entire time a real async task (e.g. a pending
IndexedDB request) is in flight — not just between tasks. If a second task is
queued while the first is still pending, `push` brings the array's length
from 0 to 1, the `length === 1` guard treats that as "queue was idle", and
the second task runs immediately, concurrently with the still-in-flight
first one — instead of waiting for the first task to finish and re-invoke
`this.processing` itself.

**Test:** `test/dao/queue-order.spec.js` — REG-003c reproduces this with two
tasks, one of which is still pending (via `setTimeout`) when the second is
queued, and locks in the actual (out-of-order) result.

## BUG-4 (moderate): `<% %>` / `{% %}` two-level nesting silently breaks if the two tag styles ever collide in one source

`docs/KNOWN-CONTRACTS.md` states the intended contract:

> `<% %>` : outer template level
> `{% %}` : nested template level generated from outer templates

`compile()`'s tag-style detection picks `{% %}` whenever the *raw source
string* contains anything matching `/{%(.*?)%}/g`, full stop — it doesn't
know or care whether that text is meant as literal output, a JS string
inside a `<% %>` code block, or genuine `{% %}` markup:

```js
if (!source.match(/{%(.*?)%}/g) && source.match(/<%(.*?)%>/g)) tag = ['<%','%>'];
```

So the two-level contract only actually holds across **two separate
`tpl()` calls** — an outer pass compiled with `<% %>` whose *output string*
happens to contain `{% %}` text, fed into a second `tpl()` call. Confirmed
working in `test/grid/dependency-tracking.spec.js`'s sibling,
`test/tpl/nested-template.spec.js` REG-002f — but only because the outer
template builds its `{%...%}` fragment via `print('{'+'%=label'+i+'%'+'}')`
(string concatenation), never writing the literal two-character sequences
`{%` / `%}` directly into the outer source.

If a template author instead writes the "nested" markup directly into the
outer source (the more natural, and more likely, way to write this), e.g.:

```js
tpl('<% for(var i=0;i<n;i++){ %>{%=label%}<% } %>', { n: 2, label: 'x' })
```

`compile()` finds a `{%...%}` match anywhere in that string and silently
compiles the **entire** template with `{% %}` tags instead. The `<% %>` loop
is no longer recognized as template syntax at all — it survives as literal
output text — while the lone `{%=label%}` in the middle still gets
interpolated once. Result: `'<% for(var i=0;i<n;i++){ %>x<% } %>'`, not the
looped `'xx'` a reader of `KNOWN-CONTRACTS.md` would reasonably expect.
There is no warning, error, or indication that the outer tag style was
silently discarded.

**Test:** `test/tpl/nested-template.spec.js` — REG-002f (correct two-pass
pattern) and REG-002g (the pitfall, locked in as a regression case).

## Formula error handling (REG-009 / REG-010) — works as shipped

No bug found here: `calc()`'s `try { ... } catch(e) { this.innerHTML = e.message; }`
correctly catches a bad formula and displays the JS error text, and the cell
recovers cleanly on the next edit (formula attribute is removed if the new
content doesn't start with `=`, or replaced if it's a new formula). Covered
by `test/grid/formula-basics.spec.js`.

## REG-001 ("running") — dropped, not a real feature

The original `REGRESSION_PLAN.md` listed "REG-001 running" with no
description and no code to test against. Nothing in `src/*.js` implements an
app "running" state (`Application` in `jsroll.ui.js` has a lifecycle, but no
test description ever specified what "running" was supposed to verify about
it). Rather than invent behavior to test, this case is recorded as dropped
in the consolidated `test/REGRESSION_PLAN.md`.

## Suggested next steps (not applied — this audit only adds tests)

1. Fix BUG-1: bind `fn.call(this, table)` instead of `fn.call(table)` inside
   `calc()`, and adjust `cellValue()`'s registration accordingly so the
   dependency graph is actually reachable from a formula.
2. Fix BUG-2: drop the stray `true` argument in both `refless()` and
   `depend()` so they operate on the real cell elements.
3. Re-verify REG-013 (cycle safety) once 1 and 2 are fixed — a *working*
   `depend()` reintroduces the possibility of genuine infinite recalculation
   for a true cycle, since `setTimeout(fn, 0)` chains still forever re-queue
   without a visited-set guard. A cycle-detection guard (e.g. a "currently
   recalculating" flag per cell, cleared after each `calc()`) should probably
   ship alongside the BUG-2 fix, not after it.
4. Fix BUG-3: track "currently running" explicitly (e.g. a boolean flag) so
   `set processing` never restarts consumption while a task is genuinely
   still pending.
