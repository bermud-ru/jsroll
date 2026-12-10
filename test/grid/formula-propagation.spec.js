// Распространение пересчёта по графу зависимостей (после исправления BUG-1 / BUG-2).
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { withPage, closeAll } = require('../support/browser');

test.after(closeAll);

test('REG-007: 2-hop chain (A -> B -> C) propagates', async () => {
    await withPage('grid.html', async (page, errors) => {
        await page.evaluate(() => window.buildGrid(1, 3));
        await page.evaluate(() => window.editCell(0, 1, '2'));
        await page.evaluate(() => window.editCell(0, 2, '=this.cellValue(0,1)+1'));
        await page.evaluate(() => window.editCell(0, 3, '=this.cellValue(0,2)*10'));
        assert.equal(await page.evaluate(() => window.getCellHTML(0, 3)), '30');
        await page.evaluate(() => window.editCell(0, 1, '4'));
        await page.evaluate(() => window.settleAsync());
        assert.equal(await page.evaluate(() => window.getCellHTML(0, 2)), '5');
        assert.equal(await page.evaluate(() => window.getCellHTML(0, 3)), '50');
        assert.equal(errors.length, 0);
    });
});

test('REG-008/REG-012: diamond (A->B, A->C, B+C->D) propagates to D', async () => {
    await withPage('grid.html', async (page) => {
        await page.evaluate(() => window.buildGrid(1, 4));
        await page.evaluate(() => window.editCell(0, 1, '1'));
        await page.evaluate(() => window.editCell(0, 2, '=this.cellValue(0,1)+1'));
        await page.evaluate(() => window.editCell(0, 3, '=this.cellValue(0,1)+2'));
        await page.evaluate(() => window.editCell(0, 4, '=this.cellValue(0,2)+this.cellValue(0,3)'));
        assert.equal(await page.evaluate(() => window.getCellHTML(0, 4)), '5');
        await page.evaluate(() => window.editCell(0, 1, '10'));
        await page.evaluate(() => window.settleAsync());
        assert.equal(await page.evaluate(() => window.getCellHTML(0, 4)), '23'); // (10+1)+(10+2)
    });
});

test('REG-011: fanout (A -> B, C, D) updates every dependent', async () => {
    await withPage('grid.html', async (page) => {
        await page.evaluate(() => window.buildGrid(1, 4));
        await page.evaluate(() => window.editCell(0, 1, '3'));
        for (const c of [2, 3, 4]) await page.evaluate((c) => window.editCell(0, c, '=this.cellValue(0,1)*' + c), c);
        await page.evaluate(() => window.editCell(0, 1, '7'));
        await page.evaluate(() => window.settleAsync());
        const v = await page.evaluate(() => [2, 3, 4].map((c) => window.getCellHTML(0, c)));
        assert.deepEqual(v, ['14', '21', '28']);
    });
});

test('REG-016: referencing a missing cell shows #REF! instead of throwing', async () => {
    await withPage('grid.html', async (page, errors) => {
        await page.evaluate(() => window.buildGrid(1, 2));
        await page.evaluate(() => window.editCell(0, 1, '=this.cellValue(9,9)'));
        assert.ok((await page.evaluate(() => window.getCellHTML(0, 1))).indexOf('#REF!') === 0);
        assert.equal(errors.length, 0);
    });
});

test('REG-017: a formula result with HTML is not used to show an error as markup', async () => {
    await withPage('grid.html', async (page) => {
        await page.evaluate(() => window.buildGrid(1, 1));
        await page.evaluate(() => window.editCell(0, 1, '=(function(){ throw new Error("<img src=x onerror=1>") })()'));
        // текст ошибки — как текст, а не разметка
        assert.equal(await page.evaluate(() => document.querySelectorAll('#host img').length), 0);
    });
});
