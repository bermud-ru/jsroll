'use strict';
// Запасной движок для окружений, где нельзя скачать Chromium (CI без доступа к CDN Playwright).
// Реализует ровно тот кусок API Playwright, который используют спеки: chromium.launch(), newPage(),
// page.goto(file://...), page.evaluate(fn, arg), page.on('pageerror'), page.close().
// Включается переменной окружения JSROLL_TEST_ENGINE=jsdom. Для contentEditable/Range-сценариев
// по-прежнему нужен настоящий браузер, но логика формул, DAO-очереди и tpl() проверяется полностью.
const { JSDOM, VirtualConsole } = require('jsdom');

class Page {
    constructor() { this.handlers = { pageerror: [] }; this.dom = null; }
    on(ev, h) { (this.handlers[ev] = this.handlers[ev] || []).push(h); }
    async goto(url) {
        const file = decodeURIComponent(url.replace(/^file:\/\//, ''));
        const vc = new VirtualConsole();
        vc.on('jsdomError', (e) => (this.handlers.pageerror || []).forEach((h) => h(e.detail || e)));
        this.dom = await JSDOM.fromFile(file, {
            runScripts: 'dangerously', resources: 'usable', pretendToBeVisual: true, virtualConsole: vc,
            beforeParse: (w) => {
                w.document.queryCommandSupported = () => false;
                w.document.execCommand = () => false;
                w.addEventListener('error', (e) => (this.handlers.pageerror || []).forEach((h) => h(e.error || new Error(e.message))));
            },
        });
        await new Promise((res) => this.dom.window.addEventListener('load', res));
    }
    async evaluate(fn, arg) {
        const w = this.dom.window;
        const f = w.eval('(' + fn.toString() + ')');
        const r = await f(arg);
        // результат пересекает границу «страница -> тест» только в виде JSON (как в Playwright)
        return r === undefined ? undefined : JSON.parse(JSON.stringify(r));
    }
    async close() { if (this.dom) this.dom.window.close(); }
}

module.exports = { chromium: { launch: async () => ({ newPage: async () => new Page(), close: async () => {} }) } };
