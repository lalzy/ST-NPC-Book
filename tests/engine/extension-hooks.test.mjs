// The sister-extension contract inside NPC Book (src/core/runtime.js, extHooks.js, fields.js, lockedTraits.js):
// hooks are piped in registration order, failures never break NPC Book, fields / sections / derived values / locked traits.
import test from 'node:test';
import assert from 'node:assert/strict';
import { extensions } from '../../src/core/runtime.js';
import {
    extsWith, callExt, pipe, newNpcBlock, claimedEntryKeys, runEntryHooks, transformEntry, transformEntries,
    outfitCatalog, instanceCreated, sheetSaved, sheetLabelOf, sceneButtonsOf,
} from '../../src/core/extHooks.js';
import {
    customSections, customFields, fieldKey, fieldValue, sourceValue, deriveValue, coerceField, arrangeFields,
    attrsWithFields, fieldsFromEntry, mergeFieldValues, identityFieldPrompts, fieldInstructions, sectionXml,
} from '../../src/core/fields.js';
import { lockedTraits, traitsOf, lockedValue } from '../../src/core/lockedTraits.js';
import { esc, clone, sig, initials, xa, xt, indent } from '../../src/core/utils.js';

const quiet = () => { const w = console.warn; console.warn = () => {}; return () => { console.warn = w; }; };
function withExts(defs, fn) {
    extensions.clear();
    for (const d of defs) extensions.set(d.id, d);
    try { return fn(); } finally { extensions.clear(); }
}

test('utils: escaping, clone, sig, initials, indent', () => {
    assert.equal(esc('<a href="x">\'&'), '&lt;a href=&quot;x&quot;&gt;&#39;&amp;');
    assert.equal(xa('"<&>'), '&quot;&lt;&amp;&gt;');
    assert.equal(xt('"<&>'), '"&lt;&amp;&gt;');
    const o = { a: [1] };
    const c = clone(o); c.a.push(2);
    assert.deepEqual(o.a, [1]);
    assert.equal(clone(undefined), null);
    assert.equal(sig('abc'), sig('abc'));
    assert.notEqual(sig('abc'), sig('abd'));
    assert.match(sig(''), /^0:/);
    assert.equal(initials('lily rose hart'), 'LR');
    assert.equal(initials(''), '?');
    assert.equal(indent('a\n\nb', 2), '  a\n\n  b');
});

test('no extensions: every helper is a no-op', () => withExts([], () => {
    assert.deepEqual(extsWith('x'), []);
    assert.equal(pipe('transformReply', 'text'), 'text');
    assert.equal(newNpcBlock(), '');
    assert.deepEqual([...claimedEntryKeys()], []);
    const list = [{ id: 'a' }];
    assert.equal(transformEntries(list, {}), list, 'the same array');
    assert.deepEqual(outfitCatalog({}), { items: [], strict: false, actions: [] });
    assert.deepEqual(customFields(), []);
    assert.equal(fieldInstructions(), '');
}));

test('pipe: registration order, each gets the previous result, undefined keeps it, a throwing hook is skipped', () => withExts([
    { id: 'a', transformReply: (t) => `${t}+a` },
    { id: 'b', transformReply: () => undefined },
    { id: 'c', transformReply: () => { throw new Error('boom'); } },
    { id: 'd', transformReply: (t, info) => `${t}+d${info.n}` },
], () => {
    const restore = quiet();
    try { assert.equal(pipe('transformReply', 'x', { n: 1 }), 'x+a+d1'); } finally { restore(); }
    assert.equal(callExt({ id: 'z', h: () => 5 }, 'h'), 5);
}));

test('newNpcBlock: the first reason given', () => withExts([{ id: 'a', newNpcBlocked: () => '' }, { id: 'b', newNpcBlocked: () => 'Sheet open' }, { id: 'c', newNpcBlocked: () => 'later' }], () => {
    assert.equal(newNpcBlock(), 'Sheet open');
}));

test('transformEntry: replace, keep, drop; a non-object result drops the entry', () => withExts([
    { id: 'a', transformEntry: (e) => (e.id === 'drop' ? null : { ...e, a: 1 }) },
    { id: 'b', transformEntry: (e) => (e.id === 'bad' ? 'string' : undefined) },
], () => {
    assert.deepEqual(transformEntry({ id: 'x' }, {}), { id: 'x', a: 1 });
    assert.equal(transformEntry({ id: 'drop' }, {}), null);
    assert.equal(transformEntry({ id: 'bad' }, {}), null);
    assert.deepEqual(transformEntries([{ id: 'x' }, { id: 'drop' }, 'raw'], {}), [{ id: 'x', a: 1 }, 'raw']);
}));

test('runEntryHooks: field values go into the extension data first; onTrackerEntry gets a copy; undefined leaves data alone', () => withExts([
    { id: 'bio', fields: [{ name: 'Life goal' }, { name: 'Level', type: 'number' }], onTrackerEntry: ({ data }) => ({ ...(data || {}), seen: true }) },
    { id: 'other', onTrackerEntry: () => undefined },
], () => {
    const store = { bio: { old: 1 }, other: { keep: true } };
    const original = store.bio;
    runEntryHooks({ kind: 'char', entry: { life_goal: 'fame', traits: { level: '3' } } }, id => store[id], (id, v) => { store[id] = v; });
    assert.deepEqual(store.bio, { old: 1, life_goal: 'fame', level: 3, seen: true });
    assert.deepEqual(original, { old: 1 }, 'the stored object itself was not changed');
    assert.deepEqual(store.other, { keep: true });
    const user = {};
    runEntryHooks({ kind: 'user', entry: { life_goal: 'x' } }, id => user[id], (id, v) => { user[id] = v; });
    assert.deepEqual(user, { bio: { seen: true } }, 'fields are read for NPCs only');
}));

test('claimedEntryKeys: entryKeys and field prompt names, lower case', () => withExts([{ id: 'a', entryKeys: ['Sheet', 'hp'], fields: [{ name: 'Life Goal' }] }], () => {
    assert.deepEqual([...claimedEntryKeys()].sort(), ['hp', 'life_goal', 'sheet']);
}));

test('outfitCatalog: items merged by id, strict if any is strict, edit actions listed', () => withExts([
    { id: 'wardrobe', label: 'Wardrobe', outfitCatalog: () => ({ items: [{ id: 'a', name: 'A' }, { id: 'b' }], strict: true, onEdit: () => 1 }) },
    { id: 'shop', outfitCatalog: () => ({ items: [{ id: 'a', name: 'A2' }, { id: 'c', name: 'C' }], editLabel: 'Shop' }) },
    { id: 'none', outfitCatalog: () => null },
], () => {
    const c = outfitCatalog({ source: 'tracker' });
    assert.deepEqual(c.items.map(i => i.name), ['A', 'C'], 'nameless dropped, first id wins');
    assert.equal(c.strict, true);
    assert.deepEqual(c.actions.map(a => [a.extId, a.label, typeof a.run]), [['wardrobe', 'Edit Wardrobe', 'function'], ['shop', 'Shop', 'object']]);
}));

test('instanceCreated / sheetSaved / sheetLabelOf', () => withExts([
    { id: 'x', onInstanceCreate: ({ data }) => ({ ...(data || {}), hp: 10 }), cardTab: { label: 'Sheet', onSave: (i) => { saved.push(i); } }, sheetLabel: ({ data }) => `Sheet (${data?.n ?? 0})` },
], () => {
    const inst = { ext: { x: { lvl: 1 } } };
    instanceCreated(inst, {});
    assert.deepEqual(inst.ext.x, { lvl: 1, hp: 10 });
    sheetSaved(extensions.get('x'), 'cardTab', { ok: 1 });
    assert.deepEqual(saved, [{ ok: 1 }]);
    assert.equal(sheetLabelOf(extensions.get('x'), { data: { n: 2 } }), 'Sheet (2)');
    assert.equal(sheetLabelOf({ id: 'y', cardTab: { label: 'Bio' } }), 'Bio sheet');
    assert.equal(sheetLabelOf({ id: 'z', sheetLabel: 'Z!' }), 'Z!');
}));
const saved = [];

test('customFields: defaults (identity, string, prompt from the name, key from the prompt), unknown place / type fall back', () => withExts([
    { id: 'bio', fields: [{ name: 'Life Goal' }, { name: '9 lives', type: 'number', place: 'profile', key: 'lives' }, { name: 'Odd', place: 'nowhere', type: 'date' }, { place: 'root' }] },
], () => {
    const f = customFields();
    assert.equal(f.length, 3, 'a field without a name is dropped');
    assert.deepEqual([f[0].place, f[0].type, f[0].prompt, f[0].key], ['identity', 'string', 'Life_Goal'.toLowerCase(), 'life_goal']);
    assert.deepEqual([f[1].place, f[1].prompt, f[1].key], ['profile', '_9_lives', 'lives']);
    assert.deepEqual([f[2].place, f[2].type], ['identity', 'string']);
    assert.deepEqual(customFields('profile').map(x => x.name), ['9 lives']);
    assert.deepEqual(identityFieldPrompts(), ['life_goal', 'odd']);
}));

test('customSections: ids unique, built-in places refused; fields can join a section', () => withExts([
    { id: 'bio', sections: [{ id: 'biography', label: 'Bio', after: 'profile' }, { id: 'identity' }, { id: 'biography' }, {}], fields: [{ name: 'Goals', place: 'biography' }] },
], () => {
    const s = customSections();
    assert.deepEqual(s.map(x => [x.id, x.label, x.prompt, x.after]), [['biography', 'Bio', 'biography', 'profile']]);
    assert.equal(customFields()[0].place, 'biography');
    const card = { ext: { bio: { goals: 'fame & "glory"' } } };
    assert.deepEqual(sectionXml(card), ['<biography goals="fame &amp; &quot;glory&quot;"/>']);
    assert.deepEqual(sectionXml({ ext: {} }), [], 'empty sections are left out');
}));

test('fieldKey / coerceField', () => {
    for (const k of ['life-goal', 'life_goal', 'Life Goal', 'lifeGoal']) assert.equal(fieldKey(k), 'lifegoal');
    assert.equal(coerceField({ type: 'number' }, '3.5 kg'), 3.5);
    assert.equal(coerceField({ type: 'number' }, 'many'), undefined);
    assert.equal(coerceField({ type: 'number' }, Infinity), undefined);
    assert.equal(coerceField({ type: 'boolean' }, 'Yes'), true);
    assert.equal(coerceField({ type: 'boolean' }, '0'), false);
    assert.equal(coerceField({ type: 'boolean' }, 'maybe'), undefined);
    assert.equal(coerceField({ type: 'string' }, '  hi '), 'hi');
    assert.equal(coerceField({ type: 'string' }, { a: 1 }), undefined);
    assert.equal(coerceField({ type: 'string' }, null), undefined);
});

test('derived fields: a word map ("|" alternatives, "*" otherwise) or a function; sourceValue reads traits, profile, fields', () => withExts([
    { id: 'bio', fields: [
        { name: 'Hormone', dependsOn: 'gender', derive: { 'male|man': 'testosterone', 'female|woman': 'estrogen', '*': 'N/A' } },
        { name: 'Shout', dependsOn: 'name', derive: (v) => String(v).toUpperCase() },
        { name: 'Echo', dependsOn: 'hormone', derive: (v) => `(${v})` },
        { name: 'Broken', dependsOn: 'name', derive: () => { throw new Error('x'); } },
    ] },
], () => {
    const [hormone, shout, echo, broken] = customFields();
    const card = { name: 'Bo', traits: { Gender: 'Man' }, ext: {} };
    assert.equal(fieldValue(card, hormone), 'testosterone');
    assert.equal(fieldValue({ ...card, traits: { gender: 'other' } }, hormone), 'N/A');
    assert.equal(fieldValue({ ...card, traits: {} }, hormone), 'N/A', 'an empty source is "*" too');
    assert.equal(fieldValue(card, shout), 'BO');
    assert.equal(fieldValue(card, echo), '(testosterone)', 'a field derived from another field');
    const restore = quiet();
    try { assert.equal(deriveValue(broken, card), undefined); } finally { restore(); }
    assert.equal(sourceValue({ traits: { gender: 'female' } }, 'pronouns'), 'she/her');
    assert.equal(sourceValue({ pronouns: 'they/them', traits: { gender: 'female' } }, 'pronouns'), 'they/them');
    assert.equal(sourceValue({ sexualExperience: 'some' }, 'sexual_experience'), 'some');
    assert.equal(sourceValue(null, 'name'), undefined);
    assert.deepEqual(fieldsFromEntry({ hormone: 'x', shout: 'y' }), {}, 'derived fields are never written by the LLM');
}));

test('a field cycle (a ← b ← a) stops instead of looping', () => withExts([
    { id: 'c', fields: [{ name: 'A', dependsOn: 'b', derive: (v) => `a${v ?? ''}` }, { name: 'B', dependsOn: 'a', derive: (v) => `b${v ?? ''}` }] },
], () => {
    const v = fieldValue({ ext: {} }, customFields()[0]);
    assert.match(String(v), /^a(ba)*b?/);
    assert.ok(String(v).length < 20);
}));

test('fieldsFromEntry / mergeFieldValues: top level or traits, loose keys, typed; merged into ext', () => withExts([
    { id: 'bio', fields: [{ name: 'Life goal' }, { name: 'Brave', type: 'boolean' }] },
], () => {
    assert.deepEqual(fieldsFromEntry({ 'Life-Goal': 'fame', traits: { brave: 'yes' } }), { bio: { life_goal: 'fame', brave: true } });
    assert.deepEqual(fieldsFromEntry({ brave: 'maybe' }), {});
    const ext = { bio: { old: 1 }, junk: 'x' };
    assert.deepEqual(mergeFieldValues(ext, { bio: { brave: false }, junk: { a: 1 } }), { bio: { old: 1, brave: false }, junk: { a: 1 } });
}));

test('arrangeFields / attrsWithFields: before / after anchors, several after one anchor keep their order, empty values left out', () => withExts([
    { id: 'x', fields: [
        { name: 'First', place: 'root', before: 'name' },
        { name: 'After1', place: 'root', after: 'id' },
        { name: 'After2', place: 'root', after: 'id' },
        { name: 'Lost', place: 'root', after: 'nope' },
        { name: 'Flag', place: 'root', type: 'boolean' },
    ] },
], () => {
    const base = [{ key: 'id', text: ' id="a"' }, { key: 'name', text: ' name="A"' }];
    const card = { ext: { x: { first: '1', after1: '2', after2: '3', lost: '4', flag: false } } };
    assert.equal(attrsWithFields(base, card, 'root'), ' id="a" after1="2" after2="3" first="1" name="A" lost="4"');
    card.ext.x.flag = true;
    assert.match(attrsWithFields(base, card, 'root'), / flag="true"$/);
    assert.match(fieldInstructions(), /"first" \(text\).*"flag" \(true or false\)/);
}));

test('lockedTraits: an extension\'s values replace the card\'s, under the card\'s own key spelling; errors skipped', () => withExts([
    { id: 'sheet', lockedTraits: ({ scope, data }) => (data?.race ? { race: data.race, class: null, Scope: scope } : null) },
    { id: 'broken', lockedTraits: () => { throw new Error('x'); } },
    { id: 'tab', lockedTraitsInState: false, lockedTraits: () => ({ mood: 'grim' }) },
], () => {
    const restore = quiet();
    try {
        const card = { traits: { Race: 'human', class: 'thief' }, ext: { sheet: { race: 'elf' } } };
        assert.deepEqual(lockedTraits(card, 'instance'), { Race: 'elf', Scope: 'instance', mood: 'grim' });
        assert.deepEqual(lockedTraits(card, 'instance', card.ext, { forState: true }), { Race: 'elf', Scope: 'instance' });
        assert.deepEqual(traitsOf(card), { Race: 'elf', class: 'thief', Scope: 'template', mood: 'grim' });
        assert.equal(lockedValue({ Race: 'elf' }, 'race'), 'elf');
        assert.equal(lockedValue({ Race: 'elf' }, 'class'), undefined);
        assert.deepEqual(lockedTraits(null), {});
        assert.deepEqual(lockedTraits(card, 'template', { sheet: { race: 'orc' } }).Race, 'orc', 'a draft ext overrides');
    } finally { restore(); }
}));

test('scene-bar buttons: sceneButton, then sceneButtons (API 28), in registration order; ones without onClick left out', () => {
    const f = () => {};
    withExts([
        { id: 'a', sceneButton: { icon: 'fa-a', onClick: f } },
        { id: 'b', sceneButton: { icon: 'fa-b1', onClick: f }, sceneButtons: [{ icon: 'fa-b2', onClick: f }, { icon: 'fa-none' }, { icon: 'fa-b3', onClick: f }] },
        { id: 'c', sceneButtons: 'not a list' },
    ], () => {
        assert.deepEqual(sceneButtonsOf().map(x => `${x.ext.id}:${x.i}:${x.button.icon}`), ['a:0:fa-a', 'b:0:fa-b1', 'b:1:fa-b2', 'b:3:fa-b3']);
    });
});
