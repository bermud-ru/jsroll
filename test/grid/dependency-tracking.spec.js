// REG-004 verifies that this.cellValue() registers an automatic dependency.
// The remaining cases document table.cell(..., true) as a one-shot read that
// deliberately does not register a dependency.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { withPage, closeAll } = require('../support/browser');

test.after(closeAll);

test('REG-004: this.cellValue(...) works inside a formula and returns the cell VALUE (BUG-1 fixed)', async () => {
    await withPage('grid.html', async (page) => {
        await page.evaluate(() => window.buildGrid(2, 2));
        await page.evaluate(() => window.editCell(0, 1, '5'));
        await page.evaluate(() => window.editCell(0, 2, '=this.cellValue(0,1)*2'));
        assert.equal(await page.evaluate(() => window.getCellHTML(0, 2)), '10');
        // зависимость зарегистрирована в обе стороны
        assert.deepEqual(await page.evaluate(() => window.hasCellRef(0, 2)), ['0:1']);
        assert.deepEqual(await page.evaluate(() => window.hasCellDepend(0, 1)), ['0:2']);
    });
});

test('REG-004b: [documents workaround] table.cell(r,c,true) computes once but registers no dependency', async () => {
    await withPage('grid.html', async (page) => {
        await page.evaluate(() => window.buildGrid(2, 2));
        await page.evaluate(() => window.editCell(0, 1, '5'));
        // This is the only formula style that actually works in this codebase -
        // see examples/grid/index.html's REF(), which is built on exactly this call.
        await page.evaluate(() => window.editCell(0, 2, "=table.cell(0,1,true)"));
        assert.equal(await page.evaluate(() => window.getCellHTML(0, 2)), '5');

        // No .ref/.depend edge was ever created, on either side.
        assert.equal(await page.evaluate(() => window.hasCellRef(0, 2)), null);
        assert.equal(await page.evaluate(() => window.hasCellDepend(0, 1)), null);

        // Changing the source cell does NOT recalculate the dependent formula cell.
        await page.evaluate(() => window.editCell(0, 1, '42'));
        await page.evaluate(() => window.settleAsync());
        assert.equal(await page.evaluate(() => window.getCellHTML(0, 1)), '42');
        assert.equal(
            await page.evaluate(() => window.getCellHTML(0, 2)),
            '5',
            'B1 is stale: the grid never recalculates cells that depend on a changed cell'
        );
    });
});

test('REG-007: [documents BUG-1 downstream effect] a 2-hop chain (A -> B -> C) does not propagate', async () => {
    await withPage('grid.html', async (page) => {
        await page.evaluate(() => window.buildGrid(3, 1));
        await page.evaluate(() => window.editCell(0, 1, '10'));
        await page.evaluate(() => window.editCell(1, 1, '=table.cell(0,1,true)'));
        await page.evaluate(() => window.editCell(2, 1, '=table.cell(1,1,true)'));
        assert.equal(await page.evaluate(() => window.getCellHTML(1, 1)), '10');
        assert.equal(await page.evaluate(() => window.getCellHTML(2, 1)), '10');

        await page.evaluate(() => window.editCell(0, 1, '99'));
        await page.evaluate(() => window.settleAsync());
        assert.equal(
            await page.evaluate(() => window.getCellHTML(1, 1)),
            '10',
            'B is stale, so C (which reads B) can never catch up either'
        );
        assert.equal(await page.evaluate(() => window.getCellHTML(2, 1)), '10');
    });
});

test('REG-008/REG-012: [documents BUG-1 downstream effect] diamond (A->B, A->C, B+C->D) does not propagate', async () => {
    await withPage('grid.html', async (page) => {
        await page.evaluate(() => window.buildGrid(4, 1));
        await page.evaluate(() => window.editCell(0, 1, '2'));
        await page.evaluate(() => window.editCell(1, 1, '=table.cell(0,1,true)'));       // B = A
        await page.evaluate(() => window.editCell(2, 1, '=table.cell(0,1,true)'));       // C = A
        await page.evaluate(() => window.editCell(3, 1, '=Number(table.cell(1,1,true))+Number(table.cell(2,1,true))')); // D = B+C
        assert.equal(await page.evaluate(() => window.getCellHTML(3, 1)), '4');

        await page.evaluate(() => window.editCell(0, 1, '10'));
        await page.evaluate(() => window.settleAsync());
        assert.equal(
            await page.evaluate(() => window.getCellHTML(3, 1)),
            '4',
            'D never recalculates: neither B nor C picked up the change to A'
        );
    });
});

test('REG-011: [documents BUG-1 downstream effect] fanout (A -> B, C, D) does not propagate to any dependent', async () => {
    await withPage('grid.html', async (page) => {
        await page.evaluate(() => window.buildGrid(4, 1));
        await page.evaluate(() => window.editCell(0, 1, '1'));
        await page.evaluate(() => window.editCell(1, 1, '=table.cell(0,1,true)'));
        await page.evaluate(() => window.editCell(2, 1, '=table.cell(0,1,true)'));
        await page.evaluate(() => window.editCell(3, 1, '=table.cell(0,1,true)'));

        await page.evaluate(() => window.editCell(0, 1, '7'));
        await page.evaluate(() => window.settleAsync());
        for (const row of [1, 2, 3]) {
            assert.equal(
                await page.evaluate((r) => window.getCellHTML(r, 1), row),
                '1',
                'row ' + row + ' should have recalculated to 7 but stayed stale'
            );
        }
    });
});
