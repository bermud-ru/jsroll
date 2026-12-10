'use strict';
// Shared real-browser harness used by every *.spec.js file.
//
// Why a real browser instead of jsdom/mocks: jsroll's grid module (jsroll.ui.grid.js)
// relies on contentEditable, execCommand('insertBrOnReturn'), focusin/focusout
// bubbling, and Range/Selection — behavior jsdom does not implement faithfully.
// Playwright (already available in this environment) drives real Chromium, so
// tests exercise the exact same DOM behavior an end user's browser would.
//
// Usage:
//   const { withPage } = require('../support/browser');
//   test('...', async () => { await withPage('grid.html', async (page) => { ... }); });

const path = require('path');
const { chromium } = process.env.JSROLL_TEST_ENGINE === 'jsdom' ? require('./jsdom-engine') : require('playwright');

let browserPromise = null;
function getBrowser() {
    if (!browserPromise) browserPromise = chromium.launch();
    return browserPromise;
}

/**
 * @param {string} fixture  filename under test/fixtures/
 * @param {(page: import('playwright').Page) => Promise<void>} fn
 */
async function withPage(fixture, fn) {
    const browser = await getBrowser();
    const page = await browser.newPage();
    // Surface page-side console.error/uncaught exceptions in test output —
    // several of the bugs documented in AUDIT.md only manifest as a silent
    // exception inside a setTimeout() callback, which would otherwise vanish.
    const pageErrors = [];
    page.on('pageerror', (err) => pageErrors.push(err));
    try {
        const url = 'file://' + path.join(__dirname, '..', 'fixtures', fixture);
        await page.goto(url);
        await fn(page, pageErrors);
    } finally {
        await page.close();
    }
}

async function closeAll() {
    if (browserPromise) {
        const b = await browserPromise;
        await b.close();
        browserPromise = null;
    }
}

module.exports = { withPage, closeAll };
