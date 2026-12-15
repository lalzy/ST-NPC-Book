// Picked fields and fields the LLM never sees (API 35): llm: false keeps a field out of the prompt, the tracking rules
// and tracker entries; pick / display / pickIcon make the editor show a read-only box and a button instead of a text box.
import test from 'node:test';
import assert from 'node:assert/strict';
import { extensions } from '../../src/core/runtime.js';
import { claimedEntryKeys } from '../../src/core/extHooks.js';
import {
    attrsWithFields, customFields, fieldDisplay, fieldInputHtml, fieldInstructions, fieldsFromEntry, identityFieldPrompts, sectionXml,
} from '../../src/core/fields.js';

function withExts(defs, fn) {
    extensions.clear();
    for (const d of defs) extensions.set(d.id, d);
    try { return fn(); } finally { extensions.clear(); }
}
const pick = async () => 'v2';
const voices = { v1: 'Old sailor', v2: 'Young witch' };
const voiceField = { name: 'Voice', place: 'root', after: 'color', key: 'voice', llm: false, pick, display: (id) => voices[id] ?? '(deleted voice)', pickIcon: 'fa-microphone-lines' };

test('customFields: llm defaults to true; pick / display only when functions; pickIcon defaults to fa-list', () => withExts([
    { id: 'a', fields: [{ name: 'Goals' }, { name: 'Odd', pick: 'nope', display: 5 }, voiceField] },
], () => {
    const [goals, odd, voice] = customFields();
    assert.equal(goals.llm, true);
    assert.equal(goals.pick, null);
    assert.equal(goals.pickIcon, 'fa-list');
    assert.equal(odd.pick, null);
    assert.equal(odd.display, null);
    assert.equal(voice.llm, false);
    assert.equal(voice.pick, pick);
    assert.equal(voice.key, 'voice');
    assert.equal(voice.pickIcon, 'fa-microphone-lines');
}));

test('llm: false fields are never sent, asked for, claimed or read from entries', () => withExts([
    { id: 'tts', sections: [{ id: 'audio', label: 'Audio' }], fields: [voiceField, { name: 'Accent', place: 'identity', llm: false }, { name: 'Mic', place: 'audio', llm: false }] },
    { id: 'bio', fields: [{ name: 'Goals', place: 'profile' }] },
], () => {
    const card = { ext: { tts: { voice: 'v1', accent: 'Scottish', mic: 'x' }, bio: { goals: 'gold' } } };
    assert.equal(attrsWithFields([], card, 'root'), '');
    assert.equal(attrsWithFields([], card, 'identity'), '');
    assert.equal(attrsWithFields([], card, 'profile'), ' goals="gold"');
    assert.deepEqual(sectionXml(card), [], 'a section with only non-LLM fields is left out');
    assert.deepEqual(identityFieldPrompts(), []);
    assert.equal(fieldInstructions(), 'Also give each character these fields (in their entry, when first known or when they change): "goals" (text).');
    assert.deepEqual([...claimedEntryKeys()], ['goals']);
    assert.deepEqual(fieldsFromEntry({ voice: 'v9', accent: 'Irish', goals: 'fame' }), { bio: { goals: 'fame' } });
}));

test('fieldDisplay: the extension\'s display text, the value without one, empty for no value; a throwing display shows the value', () => withExts([
    { id: 'tts', fields: [voiceField, { name: 'Plain', pick }, { name: 'Bad', pick, display: () => { throw new Error('x'); } }] },
], () => {
    const [voice, plain, bad] = customFields();
    assert.equal(fieldDisplay(voice, 'v2'), 'Young witch');
    assert.equal(fieldDisplay(voice, 'gone'), '(deleted voice)');
    assert.equal(fieldDisplay(voice, ''), '');
    assert.equal(fieldDisplay(voice, undefined), '');
    assert.equal(fieldDisplay(plain, 'abc'), 'abc');
    const w = console.warn; console.warn = () => {};
    try { assert.equal(fieldDisplay(bad, 'abc'), 'abc'); } finally { console.warn = w; }
}));

test('fieldInputHtml: a picked field is a read-only box with the display text, the value in data-value, and a pick button', () => withExts([
    { id: 'tts', fields: [voiceField] },
], () => {
    const html = fieldInputHtml(customFields()[0], 'v1');
    assert.match(html, /^<label>Voice<div class="npcb-row npcb-xpick-row">/);
    assert.match(html, /<input type="text" class="text_pole npcb-ed-xfield" data-ext="tts" data-key="voice" data-pick="1" data-value="v1" value="Old sailor" readonly>/);
    assert.match(html, /<div class="menu_button menu_button_icon npcb-ed-xpick" title="Choose Voice"><i class="fa-solid fa-microphone-lines"><\/i><\/div>/);
    assert.match(fieldInputHtml(customFields()[0], undefined), /data-value="" value="" readonly/);
}));
