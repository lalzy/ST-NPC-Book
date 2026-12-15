// The user popover's Save (src/logic/userSave.js): it writes over the user as it is at Save, not as it was when the
// popover opened, so data another extension wrote meanwhile (setExtData: a purse set on the Overview) is kept.
import test from 'node:test';
import assert from 'node:assert/strict';
import { userOnSave } from '../../src/logic/userSave.js';

test('Save keeps another extension\'s data written while the popover was open; only the scene tabs\' drafts are replaced', () => {
    const atOpen = { posture: 'standing', ext: { sheet: { level: 1 }, shops: { purse: { silver: 0 } } } };
    const now = { ...atOpen, ext: { ...atOpen.ext, shops: { purse: { silver: 25 } } } };
    const out = userOnSave(now, { posture: 'sitting', outfit: [{ name: 'Cloak' }], drafts: { sheet: { level: 2 } } });
    assert.deepEqual(out.ext, { sheet: { level: 2 }, shops: { purse: { silver: 25 } } }, 'the purse set meanwhile kept; the sheet draft saved');
    assert.deepEqual([out.posture, out.outfit, out.dressed], ['sitting', [{ name: 'Cloak' }], true]);
});

test('Save keeps what changed on the user meanwhile (in or out of the scene); no drafts: the ext data as it is now', () => {
    const now = { absent: true, ext: { shops: { houses: [{ name: 'House' }] } } };
    const out = userOnSave(now, { posture: '', outfit: [] });
    assert.equal(out.absent, true);
    assert.deepEqual(out.ext, { shops: { houses: [{ name: 'House' }] } });
});

test('nothing given is changed', () => {
    const now = { ext: { a: { x: 1 } } };
    const drafts = { b: { y: 2 } };
    const out = userOnSave(now, { posture: 'p', outfit: [], drafts });
    out.ext.a.x = 9; out.ext.b.y = 9;
    assert.deepEqual([now.ext.a.x, drafts.b.y, now.ext.b], [1, 2, undefined]);
});
