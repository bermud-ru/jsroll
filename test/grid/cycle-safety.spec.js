// REG-013 circular reference: A=B, B=A. Engine must not hang.
//
// depend() schedules recalculation with setTimeout(fn, 0); calc() carries the
// current dependency chain and reports a repeated cell as #CYCLE!.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { withPage, closeAll } = require('../support/browser');

test.after(closeAll);

test('REG-013: a mutually-circular dependency (A=B, B=A) is detected as #CYCLE! and settles (BUG-1/2 fixed)', async () => {
    await withPage('grid.html', async (page, pageErrors) => {
        await page.evaluate(() => window.buildGrid(2, 2));
        await page.evaluate(() => window.editCell(0, 1, '=this.cellValue(0,2)')); // A = B
        await page.evaluate(() => window.editCell(0, 2, '=this.cellValue(0,1)')); // B = A

        const start = Date.now();
        await page.evaluate(() => window.settleAsync());
        const elapsed = Date.now() - start;

        assert.ok(elapsed < 2000, 'engine must settle quickly rather than hang: took ' + elapsed + 'ms');
        const html = await page.evaluate(() => [window.getCellHTML(0, 1), window.getCellHTML(0, 2)].join('|'));
        assert.ok(html.indexOf('#CYCLE!') !== -1, 'a cycle must be reported, got: ' + html);
        assert.equal(pageErrors.length, 0, 'no uncaught page errors expected: ' + pageErrors.map(String).join('; '));
    });
});

test('REG-013b: a cell referencing itself reports #CYCLE! instead of looping', async () => {
    await withPage('grid.html', async (page) => {
        await page.evaluate(() => window.buildGrid(2, 2));
        await page.evaluate(() => window.editCell(0, 1, '=this.cellValue(0,1)'));
        await page.evaluate(() => window.settleAsync());
        assert.equal(await page.evaluate(() => window.getCellHTML(0, 1)), '#CYCLE!');
    });
});
