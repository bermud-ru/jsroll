// REG-005 / REG-014 dependency replace, REG-006 / REG-015 dependency remove
//
// See AUDIT.md BUG-2: refless() and depend() (src/jsroll.ui.grid.js) both call
// `table.cell(idx[0], idx[1], true)`. The third argument (`asContent`) makes
// table.cell() return the cell's *content value* (via QueryParam(cell.innerHTML))
// instead of the cell element. refless() then does
// `if (ref && ref.hasOwnProperty('depend')) delete ref.depend[...]` - but `ref`
// is now a primitive string/number, which never has an own `depend` property,
// so the delete never runs and the stale dependency edge is never cleaned up.
//
// These tests seed the edge directly so they isolate cleanup behavior from
// formula evaluation and verify removal of stale dependency links.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { withPage, closeAll } = require('../support/browser');

test.after(closeAll);

// Wires cell (0,2) as depending on cell (0,1), the way a working cellValue()
// call would have, without going through the broken formula-eval path.
async function seedDependency(page) {
    await page.evaluate(() => {
        const t = window.__table;
        const source = t.rows[0].cells[1]; // referenced cell, e.g. "A1"
        const dependent = t.rows[0].cells[2]; // formula cell, e.g. "B1"
        source.depend = {}; source.depend['0:2'] = true;
        dependent.ref = {}; dependent.ref['0:1'] = true;
        dependent.setAttribute('formula', 'table.cell(0,1,true)');
    });
}

test('REG-005/REG-014: replacing a formula cleans up the old dependency edge (BUG-2 fixed)', async () => {
    await withPage('grid.html', async (page) => {
        await page.evaluate(() => window.buildGrid(2, 2));
        await seedDependency(page);

        // Replace B1's formula with one that no longer references A1 (B=A -> B=5).
        await page.evaluate(() => window.editCell(0, 2, '=5'));

        const depend = await page.evaluate(() => window.hasCellDepend(0, 1));
        assert.ok(!depend || depend.length === 0, 'A1.depend must not list B1 any more, got ' + JSON.stringify(depend));
        assert.equal(await page.evaluate(() => window.hasCellRef(0, 2)), null, 'B1.ref must be dropped too');
    });
});

test('REG-006/REG-015: clearing a formula back to a plain value removes the dependency edge (BUG-2 fixed)', async () => {
    await withPage('grid.html', async (page) => {
        await page.evaluate(() => window.buildGrid(2, 2));
        await seedDependency(page);

        // B=A -> plain text (user deletes the formula, typing text with no leading '=').
        await page.evaluate(() => window.editCell(0, 2, 'plain text'));

        assert.equal(await page.evaluate(() => window.getCellFormula(0, 2)), null, 'formula attribute should be gone');
        const depend = await page.evaluate(() => window.hasCellDepend(0, 1));
        assert.ok(!depend || depend.length === 0, 'A1.depend must not list B1 any more, got ' + JSON.stringify(depend));
    });
});
