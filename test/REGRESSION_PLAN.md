# jsroll regression plan

Consolidated from several previous, inconsistently-numbered audit passes
(the old file only listed REG-001..010; REG-011..015 existed only as loose
`.md` notes in `test/grid/`, and REG-005/REG-014 as well as REG-006/REG-015
were duplicate descriptions of the same case). Every case below now has a
real, runnable test. See `AUDIT.md` for the bugs these tests uncovered.

Run everything: `npm test` (see `test/README.md`).

| ID | Area | Scenario | Spec file | Status |
|----|------|----------|-----------|--------|
| REG-001 | core | app "running" state | *(not a real code path -- no such state exists in `src/*.js`; dropped, see AUDIT.md)* | dropped |
| REG-002 | tpl | `{% %}` / `<% %>` template processing, incl. nested loops/conditionals | `test/tpl/nested-template.spec.js` | passing |
| REG-003 | dao | `IDBmodel.__processing__` FIFO queue order | `test/dao/queue-order.spec.js` | passing |
| REG-004 | grid | simple dependency (B references A) | `test/grid/dependency-tracking.spec.js` | passing |
| REG-005 / REG-014 | grid | dependency replace (`B=A` -> `B=C`) | `test/grid/dependency-cleanup.spec.js` | passing |
| REG-006 / REG-015 | grid | dependency remove (`B=A` -> `B=""`) | `test/grid/dependency-cleanup.spec.js` | passing |
| REG-007 | grid | chain dependency (A->B->C) | `test/grid/formula-propagation.spec.js` | passing |
| REG-008 / REG-012 | grid | diamond dependency (A->B, A->C, B+C->D) | `test/grid/formula-propagation.spec.js` | passing |
| REG-009 | grid | formula syntax error | `test/grid/formula-basics.spec.js` | passing (works as shipped) |
| REG-010 | grid | formula recovery after an error | `test/grid/formula-basics.spec.js` | passing (works as shipped) |
| REG-011 | grid | fanout (A->B, A->C, A->D) | `test/grid/formula-propagation.spec.js` | passing |
| REG-013 | grid | circular reference (A=B, B=A) must not hang | `test/grid/cycle-safety.spec.js` | passing (`#CYCLE!` reported) |
| REG-016 | tpl | two-level `<% %>` / `{% %}` template composition (`docs/KNOWN-CONTRACTS.md`) | `test/tpl/nested-template.spec.js` (REG-002f/g) | passing |

The test cases now assert the corrected behavior. `REG-004b` remains a
documented one-shot formula workaround that intentionally does not create
automatic dependency tracking.

## Notes on numbering

- REG-001 ("running") never corresponded to any actual code in `src/*.js` --
  nothing resembling a queue/state machine named "running" exists anywhere in
  the framework. It was dropped rather than faked.
- REG-012 ("diamond") duplicated REG-008; REG-014/REG-015 duplicated
  REG-005/REG-006 almost verbatim, just under numbers a later audit pass had
  drifted to. Both IDs are kept side by side in this table so old references
  still resolve, but there is only one test per scenario now.
