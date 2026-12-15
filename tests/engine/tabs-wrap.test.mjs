// The tab bars (scene cards, the library editor, the persona sheet): tabs that don't fit on one line wrap onto a
// second row, each tab kept whole (style.css).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../../style.css', import.meta.url), 'utf8');
const rule = (sel) => {
    const m = new RegExp(`(^|\\n)${sel.replace(/[.]/g, '\\.')}\\s*\\{([^}]*)\\}`).exec(css);
    return m ? Object.fromEntries(m[2].split(';').map(x => x.split(':').map(y => y.trim())).filter(([k, v]) => k && v)) : null;
};

test('a tab bar wraps onto a second row when its tabs don\'t fit', () => {
    const bar = rule('.npcb-tabs');
    assert.equal(bar.display, 'flex');
    assert.equal(bar['flex-wrap'], 'wrap');
});

test('a tab is never broken inside', () => {
    assert.equal(rule('.npcb-tab')['white-space'], 'nowrap');
});
