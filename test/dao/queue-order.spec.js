// REG-003
// verify queued operations execute in order
//
// The "queue" is IDBmodel's private __processing__ array in src/jsroll.dao.js:
//   get processing() { pop front, call it }
//   set processing(fn) { push fn; if this was the only item, run it now }
// Each queued task is responsible for calling `this.processing` again once it
// finishes (as a real IDB store's onsuccess handler would) to advance to the
// next queued item. This is exercised directly against IDBmodel, without a
// real IndexedDB backend.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { withPage, closeAll } = require('../support/browser');

test.after(closeAll);

test('REG-003a: queued synchronous tasks that each advance the queue run in FIFO order', async () => {
    await withPage('dao.html', async (page) => {
        const order = await page.evaluate(() => {
            const model = window.IDBmodel(['t'], 'id', function () {}, function () {});
            const log = [];
            var remaining = 3;
            function task(n) {
                return function () {
                    log.push(n);
                    if (--remaining > 0) model.processing; // advance to next queued task
                };
            }
            model.processing = task(1);
            model.processing = task(2);
            model.processing = task(3);
            return log;
        });
        assert.deepEqual(order, [1, 2, 3]);
    });
});

test('REG-003b: reading .processing with an empty queue is a safe no-op', async () => {
    await withPage('dao.html', async (page) => {
        const result = await page.evaluate(() => {
            const model = window.IDBmodel(['t'], 'id', function () {}, function () {});
            return model.processing; // nothing queued -> should return false, not throw
        });
        assert.equal(result, false);
    });
});

// --- BUG-2 (see AUDIT.md): the "busy" guard only checks array length, but a
// running task is shift()'d OFF the array before it executes. So the array is
// empty for the whole duration a real async task is in flight, not just
// between tasks. A second task queued *while the first is still pending*
// finds the array empty, satisfies `length === 1` after its own push, and
// runs immediately - concurrently with the still-running first task - instead
// of waiting for the first task to finish and re-invoke `this.processing`.
// This test documents that ACTUAL (buggy) behavior as a locked-in regression
// case: it currently passes against the shipped code, and should be flipped
// to the commented-out "correct" assertion once BUG-2 is fixed.
test('REG-003c: a task queued while another is still pending waits for it (BUG-3 fixed)', async () => {
    await withPage('dao.html', async (page) => {
        const order = await page.evaluate(() => {
            return new Promise((resolve) => {
                const model = window.IDBmodel(['t'], 'id', function () {}, function () {});
                const log = [];
                model.processing = function () {
                    log.push('first-start');
                    setTimeout(function () {
                        log.push('first-end');
                        model.processing; // задача завершена -> запустить следующую
                    }, 30);
                };
                // поставлена в очередь, пока первая ещё выполняется
                model.processing = function () {
                    log.push('second');
                    resolve(log);
                };
            });
        });
        assert.deepEqual(order, ['first-start', 'first-end', 'second']);
    });
});

test('REG-003d: after the queue drains, a newly queued task starts immediately', async () => {
    await withPage('dao.html', async (page) => {
        const log = await page.evaluate(() => {
            const model = window.IDBmodel(['t'], 'id', function () {}, function () {});
            const log = [];
            model.processing = function () { log.push('a'); model.processing; };
            model.processing = function () { log.push('b'); model.processing; };
            model.processing = function () { log.push('c'); model.processing; };
            return log;
        });
        assert.deepEqual(log, ['a', 'b', 'c']);
    });
});

test('REG-003e: a task that throws does not leave the queue locked forever', async () => {
    await withPage('dao.html', async (page) => {
        const log = await page.evaluate(() => {
            const model = window.IDBmodel(['t'], 'id', function () {}, function () {});
            const log = [];
            try { model.processing = function () { throw new Error('boom'); }; } catch (e) { log.push('caught'); }
            model.processing = function () { log.push('next'); };
            return log;
        });
        assert.deepEqual(log, ['caught', 'next']);
    });
});
