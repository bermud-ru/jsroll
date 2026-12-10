// REG-002
// verify {% %} / {%= %} and <% %> / <%= %> template processing, including
// blocks nested inside control-flow (loops, loop+conditional) - the case most
// likely to break a hand-rolled tag-splitting compiler like tpl()'s (see
// compile() in src/jsroll.js).
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { withPage, closeAll } = require('../support/browser');

test.after(closeAll);

test('REG-002a: {% %} loop with nested {%= %} interpolation', async () => {
    await withPage('core.html', async (page) => {
        const html = await page.evaluate(() => {
            const src = "<ul>{% for(var i=0;i<items.length;i++){ %}<li>{%=items[i]%}</li>{% } %}</ul>";
            return window.tpl(src, { items: ['a', 'b', 'c'] });
        });
        assert.equal(html, '<ul><li>a</li><li>b</li><li>c</li></ul>');
    });
});

test('REG-002b: <% %> loop with nested <%= %> interpolation (alternate tag style)', async () => {
    await withPage('core.html', async (page) => {
        const html = await page.evaluate(() => {
            const src = "<ul><% for(var i=0;i<items.length;i++){ %><li><%=items[i]%></li><% } %></ul>";
            return window.tpl(src, { items: ['x', 'y'] });
        });
        assert.equal(html, '<ul><li>x</li><li>y</li></ul>');
    });
});

test('REG-002c: {% %} takes priority when a template mixes both tag styles', async () => {
    // compile() picks '<% %>' only when the source has NO '{% %}' match at all
    // (see: `if (!source.match(/{%(.*?)%}/g) && source.match(...))`). A template
    // that contains a literal "<% %>"-looking string alongside real {% %} logic
    // must still be parsed with the {% %} tag pair.
    await withPage('core.html', async (page) => {
        const html = await page.evaluate(() => {
            const src = "<p>{%=note%}</p>{% if(show){ %}<span>shown</span>{% } %}";
            return window.tpl(src, { note: '<% not a tag %>', show: true });
        });
        assert.equal(html, '<p><% not a tag %></p><span>shown</span>');
    });
});

test('REG-002d: loop containing a nested conditional (two levels of {% %} nesting)', async () => {
    await withPage('core.html', async (page) => {
        const html = await page.evaluate(() => {
            const src = "{% for(var i=0;i<items.length;i++){ %}" +
                "{% if(items[i]==='b'){ %}<b>{%=items[i]%}</b>{% } else { %}{%=items[i]%}{% } %}" +
                "{% } %}";
            return window.tpl(src, { items: ['a', 'b', 'c'] });
        });
        assert.equal(html, 'a<b>b</b>c');
    });
});

test('REG-002e: {% %} loop over an empty array renders nothing (zero-iteration nesting)', async () => {
    await withPage('core.html', async (page) => {
        const html = await page.evaluate(() => {
            const src = "<ul>{% for(var i=0;i<items.length;i++){ %}<li>{%=items[i]%}</li>{% } %}</ul>";
            return window.tpl(src, { items: [] });
        });
        assert.equal(html, '<ul></ul>');
    });
});

// docs/KNOWN-CONTRACTS.md states:
//   "<% %> : outer template level" / "{% %} : nested template level generated
//   from outer templates" - i.e. a genuine two-level composition, not just
//   two tag styles for the same call. compile()'s tag detection
//   (`if (!source.match(/{%(.*?)%}/g) && source.match(...)) tag = ['<%','%>']`)
//   means a SINGLE tpl() call can only ever use one tag style for its whole
//   source, and {% %} silently wins if any "{%...%}"-shaped substring is
//   present anywhere in the source at all. So the contract only holds across
//   TWO SEPARATE tpl() calls: an outer pass (tags <% %>) whose OUTPUT is a
//   string containing {% %} markup, fed into a second tpl() call.
test('REG-002f: two-pass composition (outer <% %> generates {% %} markup for a second pass)', async () => {
    await withPage('core.html', async (page) => {
        // Outer pass builds its {%...%} fragment via print()+concatenation,
        // NOT by writing the literal characters "{%"/"%}" in the source -
        // see REG-002g for why that distinction matters.
        const fragment = await page.evaluate(() => {
            const outerSrc = "<% for(var i=0;i<n;i++){ %><% print('{'+'%=label'+i+'%'+'}'); } %>";
            return window.tpl(outerSrc, { n: 2 });
        });
        assert.equal(fragment, '{%=label0%}{%=label1%}');

        const html = await page.evaluate(
            (frag) => window.tpl(frag, { label0: 'Alice', label1: 'Bob' }),
            fragment
        );
        assert.equal(html, 'AliceBob');
    });
});

test('REG-002g: literal {% %} text inside a <% %> source stays literal output (BUG-4 fixed)', async () => {
    // Тег внешнего уровня определяется первым встреченным в тексте: <% %> — внешний, {% %} — вложенный.
    await withPage('core.html', async (page) => {
        const html = await page.evaluate(() => {
            const src = '<% for(var i=0;i<n;i++){ %>{%=label%}<% } %>';
            return window.tpl(src, { n: 2, label: 'x' });
        });
        // цикл выполнен дважды, а «{%=label%}» оставлен как текст для второго прохода
        assert.equal(html, '{%=label%}{%=label%}');
    });
});

test('REG-002h: two-pass composition now works when {% %} is written directly in the outer source', async () => {
    await withPage('core.html', async (page) => {
        const html = await page.evaluate(() => {
            const outer = '<% for(var i=0;i<n;i++){ %>[{%=label%}]<% } %>';
            const second = window.tpl(outer, { n: 2 });
            return window.tpl(second, { label: 'x' });
        });
        assert.equal(html, '[x][x]');
    });
});

test('REG-002i: multi-line <% %> block is recognised', async () => {
    await withPage('core.html', async (page) => {
        const html = await page.evaluate(() => window.tpl('<%\nfor(var i=0;i<2;i++){\n%>a<%\n}\n%>', {}));
        assert.equal(html, 'aa');
    });
});
