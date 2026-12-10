// REG-009 formula syntax error, REG-010 formula recovery
//
// Unlike the dependency graph, this part of calc() works as shipped: an
// invalid formula throws inside eval(), calc()'s try/catch replaces the
// cell's content with the raw error message, and the cell's `formula`
// attribute is left set to the bad source. Re-editing the cell with plain
// (non "=") content clears the formula attribute and restores a normal cell.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { withPage, closeAll } = require('../support/browser');

test.after(closeAll);

test('REG-009: an invalid formula shows the JS error message instead of a value', async () => {
    await withPage('grid.html', async (page) => {
        await page.evaluate(() => window.buildGrid(2, 2));
        await page.evaluate(() => window.editCell(0, 1, '=this is not )( valid js'));
        assert.equal(await page.evaluate(() => window.getCellHTML(0, 1)), "Unexpected identifier 'is'");
        assert.equal(await page.evaluate(() => window.getCellFormula(0, 1)), 'this is not )( valid js');
    });
});

test('REG-010: re-editing a broken formula cell with a plain value recovers it', async () => {
    await withPage('grid.html', async (page) => {
        await page.evaluate(() => window.buildGrid(2, 2));
        await page.evaluate(() => window.editCell(0, 1, '=this is not )( valid js'));
        await page.evaluate(() => window.editCell(0, 1, '123'));
        assert.equal(await page.evaluate(() => window.getCellHTML(0, 1)), '123');
        assert.equal(await page.evaluate(() => window.getCellFormula(0, 1)), null, 'formula attribute must be removed');
    });
});

test('REG-010b: re-editing a broken formula cell with a new valid formula recovers it', async () => {
    await withPage('grid.html', async (page) => {
        await page.evaluate(() => window.buildGrid(2, 2));
        await page.evaluate(() => window.editCell(0, 2, '9'));
        await page.evaluate(() => window.editCell(0, 1, '=this is not )( valid js'));
        await page.evaluate(() => window.editCell(0, 1, "=table.cell(0,2,true)"));
        assert.equal(await page.evaluate(() => window.getCellHTML(0, 1)), '9');
        assert.equal(await page.evaluate(() => window.getCellFormula(0, 1)), 'table.cell(0,2,true)');
    });
});
