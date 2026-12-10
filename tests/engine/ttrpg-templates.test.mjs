// TTRPG templates: NPC Book's one template for every TTRPG extension. The registry (logic), then the drawer: the
// template bar picks it per chat (with no chat: for new chats), and every extension's rules block follows it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { CORE_TEMPLATE, emptyRegistry, templateList, activeId, nameError, addTemplate, renameTemplate, removeTemplate, defaultId } from '../../src/logic/ttrpgTemplates.js';

test('registry: Core is built in and first; a new template gets an id from its name; names are unique', () => {
    const reg = emptyRegistry();
    assert.deepEqual(templateList(reg), [{ id: 'builtin:core', name: 'Core rules', builtIn: true }]);
    const id = addTemplate(reg, 'GURPS');
    assert.equal(id, 'gurps');
    assert.equal(addTemplate(reg, 'Gurps!'), 'gurps-2', 'the id is free');
    assert.equal(nameError(reg, 'gurps'), 'There is already a template called "gurps".');
    assert.equal(nameError(reg, 'GURPS', 'gurps'), '', 'its own name, when renaming');
    assert.equal(nameError(reg, '  '), 'Type a name first.');
    assert.equal(nameError(reg, 'core rules'), 'There is already a template called "core rules".');
    renameTemplate(reg, id, 'GURPS Lite');
    assert.deepEqual(templateList(reg).map(t => t.name), ['Core rules', 'GURPS Lite', 'Gurps!']);
});

test('registry: the chat\'s choice, else the default; deleting the default goes back to Core; Core can\'t be deleted', () => {
    const reg = emptyRegistry();
    const id = addTemplate(reg, 'GURPS');
    assert.equal(activeId(reg, null), CORE_TEMPLATE.id);
    reg.default = id;
    assert.equal(activeId(reg, null), id);
    assert.equal(activeId(reg, CORE_TEMPLATE.id), CORE_TEMPLATE.id, 'the chat\'s choice wins');
    assert.equal(activeId(reg, 'gone'), id, 'a choice naming no template: the default');
    removeTemplate(reg, CORE_TEMPLATE.id);
    assert.equal(templateList(reg).length, 2);
    removeTemplate(reg, id);
    assert.equal(defaultId(reg), CORE_TEMPLATE.id);
    assert.equal(reg.default, CORE_TEMPLATE.id);
});

// ── the drawer, on a page ──
const dom = new JSDOM('<!DOCTYPE html><div id="extensions_settings"></div>');
Object.assign(globalThis, { window: dom.window, document: dom.window.document, CustomEvent: dom.window.CustomEvent, Blob: dom.window.Blob });
const handlers = [];
const st = {
    extensionSettings: {}, chatMetadata: null, chat: null, characterId: undefined,
    getCurrentChatId: () => (st.chat ? 'chat1' : undefined),
    saveSettingsDebounced() {}, saveMetadataDebounced() {},
    eventSource: { on: (ev, fn) => handlers.push(fn) }, event_types: { CHAT_CHANGED: 'chat_changed' },
};
globalThis.SillyTavern = { getContext: () => st };
const R = await import('../../src/ui/ttrpgRules.js');
const $ = (s) => document.querySelector(s);
const click = (el) => el.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }));
const change = (el, v) => { el.value = v; el.dispatchEvent(new dom.window.Event('change', { bubbles: true })); };
const type = (el, v) => { el.value = v; el.dispatchEvent(new dom.window.Event('input', { bubbles: true })); };
const bar = (a) => $(`.rtpl-bar [data-rt="${a}"]`);

// two extensions, each with its own store and Core rules
const ext = (id, core, presets = []) => {
    const store = { items: {} };
    const applied = [];
    const copied = [];
    R.mountRulesTemplates({
        section: { id, label: id, order: 1 }, prefix: id,
        builtIns: [{ id: 'builtin:core', name: 'Core', rules: core }, ...presets],
        store: () => store, save() {}, apply: (rules, tid) => { applied.push([tid, rules]); },
        onCopy: (from, to) => copied.push([from, to]),
    });
    return { store, applied, copied, json: () => $(`#${id}_rt_json`) };
};
const dice = ext('dice', { die: 'd100' }, [{ id: 'blank', name: 'Blank', rules: {} }]);
const travel = ext('travel', { tileMinutes: 60 });

test('the drawer: the template bar above the tabs; with no chat it picks for new chats; Core is in use, read-only', () => {
    const panel = $('#ttrpg_rules');
    assert.ok(panel.querySelector('.rtpl-bar').compareDocumentPosition(panel.querySelector('.rtpl-tabs')) & dom.window.Node.DOCUMENT_POSITION_FOLLOWING, 'the bar is above the tabs');
    assert.match($('.rtpl-barlabel').textContent, /Template for new chats/);
    assert.equal($('#rtpl_tpl_sel').value, 'builtin:core');
    assert.ok(bar('tren').classList.contains('rtpl-off') && bar('tdel').classList.contains('rtpl-off'), 'Core: no rename, no delete');
    assert.deepEqual(dice.applied.at(-1), ['builtin:core', { die: 'd100' }], 'each block puts Core in use as it mounts');
    assert.equal(dice.json().readOnly, true);
    assert.deepEqual(JSON.parse(travel.json().value), { tileMinutes: 60 });
});

test('+ makes a template every extension follows, empty in each; with no chat it is the default for new chats', () => {
    let heard = null;
    document.addEventListener('npcbook:ttrpg-template', (e) => { heard = e.detail; }, { once: true });
    click(bar('tnew'));
    $('#rtpl_tpl_name').value = 'GURPS';
    click(bar('tok'));
    assert.equal(R.activeTemplateId(), 'gurps');
    assert.deepEqual(heard, { id: 'gurps', name: 'GURPS' });
    assert.equal(st.extensionSettings.npc_book.ttrpgTemplates.default, 'gurps');
    assert.deepEqual(dice.applied.at(-1), ['gurps', {}]);
    assert.deepEqual(travel.applied.at(-1), ['gurps', {}]);
    assert.equal(dice.json().readOnly, false);
    assert.deepEqual(JSON.parse(dice.json().value), {});
});

test('a block saves its rules into the template in use; Start from puts a preset in the box', () => {
    type(dice.json(), '{"die":"3d6"}');
    click($('#dice_rt [data-rt="save"]'));
    assert.deepEqual(dice.store.items.gurps.rules, { die: '3d6' });
    assert.deepEqual(dice.applied.at(-1), ['gurps', { die: '3d6' }]);
    change($('#dice_rt_preset'), '0');
    assert.deepEqual(JSON.parse(dice.json().value), { die: 'd100' }, 'Core\'s rules in the box');
    assert.deepEqual(dice.store.items.gurps.rules, { die: '3d6' }, 'not saved until Save');
});

test('Copy copies every extension\'s rules (and tells each); Rename; Delete drops them and goes back to Core', () => {
    click(bar('tcopy'));
    assert.equal($('#rtpl_tpl_name').value, 'GURPS (copy)');
    $('#rtpl_tpl_name').value = 'GURPS 2';
    click(bar('tok'));
    assert.equal(R.activeTemplateId(), 'gurps-2');
    assert.deepEqual(dice.store.items['gurps-2'].rules, { die: '3d6' });
    assert.deepEqual(travel.store.items['gurps-2'].rules, {}, 'what it had: none');
    assert.deepEqual(dice.copied, [['gurps', 'gurps-2']]);
    click(bar('tren'));
    $('#rtpl_tpl_name').value = 'Lite';
    click(bar('tok'));
    assert.equal(R.nameOfTemplate('gurps-2'), 'Lite');
    click(bar('tdel'));
    click(bar('tdelok'));
    assert.equal('gurps-2' in dice.store.items, false);
    assert.equal(R.activeTemplateId(), 'builtin:core', 'the default was deleted: Core');
    assert.deepEqual(R.listTemplates().map(t => t.id), ['builtin:core', 'gurps']);
});

test('in a chat: the bar picks this chat\'s template; a chat that never picked starts with the default; others keep theirs', () => {
    change($('#rtpl_tpl_sel'), 'gurps'); // no chat: the default for new chats
    st.chat = []; st.chatMetadata = {};
    for (const h of handlers) h();
    assert.match($('.rtpl-barlabel').textContent, /Template in this chat/);
    assert.equal(R.activeTemplateId(), 'gurps', 'a new chat: the default');
    change($('#rtpl_tpl_sel'), 'builtin:core');
    assert.equal(R.activeTemplateId(), 'builtin:core');
    assert.deepEqual(dice.applied.at(-1), ['builtin:core', { die: 'd100' }]);
    const chat1 = st.chatMetadata;
    st.chatMetadata = {}; // another new chat
    for (const h of handlers) h();
    assert.equal(R.activeTemplateId(), 'gurps', 'the default did not change');
    assert.deepEqual(dice.applied.at(-1), ['gurps', { die: '3d6' }]);
    st.chatMetadata = chat1;
    for (const h of handlers) h();
    assert.equal(R.activeTemplateId(), 'builtin:core', 'the first chat keeps its own');
});
