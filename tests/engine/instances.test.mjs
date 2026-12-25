// Scenes, instances and template sync (src/logic/instances.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import {
    TEMPLATE_ONLY_KEYS, emptyScene, isScene, toScene, cloneScene, activeInstances, instanceFromTemplate, attachInstance,
    unusedTemplates, SYNC_GROUPS, syncKeys, templateFingerprints, templateChanges, syncFromTemplate, templateFromInstance, INSTANCE_ONLY_KEYS, addTemporary, cardDifferences, syncToTemplate,
} from '../../src/logic/instances.js';

const card = () => ({
    id: 'lily', name: 'Lily', description: 'A barmaid.', traits: { age: '24' }, folder: 'Tavern', auto: true, created: 1, updated: 2,
    outfit: [{ id: 'apron', name: 'Apron', slots: ['upper_outer'] }], ext: { wardrobe: { items: 3 } },
});

test('scenes: empty, isScene, toScene (anything else → empty), clone is deep', () => {
    assert.deepEqual(emptyScene(), { instances: {}, active: [] });
    assert.equal(isScene({ instances: {}, active: [] }), true);
    assert.equal(isScene({ instances: {}, active: {} }), false);
    assert.equal(isScene([]), false);
    assert.deepEqual(toScene('junk'), emptyScene());
    const s = { instances: { a: { id: 'a', x: [1] } }, active: ['a'] };
    const c = cloneScene(s);
    c.instances.a.x.push(2);
    assert.deepEqual(s.instances.a.x, [1]);
});

test('activeInstances: scene order, missing ids skipped', () => {
    const s = { instances: { a: { id: 'a' }, b: { id: 'b' } }, active: ['b', 'zz', 'a'] };
    assert.deepEqual(activeInstances(s).map(x => x.id), ['b', 'a']);
    assert.deepEqual(activeInstances(null), []);
});

test('instanceFromTemplate: a copy without template-only keys, starting live state, fingerprints, onCreate', () => {
    const t = card();
    let seen = null;
    const inst = instanceFromTemplate(t, { postures: ['Standing', 'Sitting'], states: ['Calm'], onCreate: (i, tt) => { seen = tt; i.extra = 1; } });
    for (const k of TEMPLATE_ONLY_KEYS) assert.equal(k in inst, false, k);
    assert.equal(inst.instanceOf, 'lily');
    assert.equal(inst.posture, 'Standing');
    assert.equal(inst.state, 'Calm');
    assert.equal(inst.feelings, '');
    assert.deepEqual(inst.outfit.map(w => w.id), ['apron']);
    assert.equal(inst.dressed, true);
    assert.deepEqual(Object.keys(inst.templateSync).sort(), syncKeys(t).sort());
    assert.equal(seen, t);
    assert.equal(inst.extra, 1);
    inst.traits.age = '99';
    assert.equal(t.traits.age, '24', 'deep copy');
    const bare = instanceFromTemplate({ id: 'x', name: 'X' });
    assert.deepEqual([bare.posture, bare.state, bare.dressed], ['', '', false]);
});

test('attachInstance: reuses the chat\'s own instance, else makes one; active once; unknown → null', () => {
    const lib = { lily: card() };
    const s = emptyScene();
    const a = attachInstance(s, 'lily', lib, {});
    a.posture = 'Kneeling';
    const b = attachInstance(s, 'lily', lib, {});
    assert.equal(b.posture, 'Kneeling');
    assert.deepEqual(s.active, ['lily']);
    assert.equal(attachInstance(s, 'ghost', lib, {}), null);
    s.active = [];
    attachInstance(s, 'lily', {}, {});
    assert.deepEqual(s.active, ['lily'], 'an existing instance is re-activated without its template');
});

test('unusedTemplates: only templates this scene never instanced', () => {
    const s = { instances: { a: {} }, active: [] };
    assert.deepEqual(Object.keys(unusedTemplates(s, { a: {}, b: {}, c: {} })), ['b', 'c']);
});

test('syncKeys: fixed groups + one per extension on the card', () => {
    assert.deepEqual(syncKeys(card()), [...SYNC_GROUPS.map(g => g.key), 'ext:wardrobe']);
    assert.deepEqual(syncKeys({}), SYNC_GROUPS.map(g => g.key));
});

test('templateChanges: nothing right after creation; edited groups listed; empty values are all the same', () => {
    const t = card();
    const inst = instanceFromTemplate(t);
    assert.deepEqual(templateChanges(inst, t), []);
    t.description = 'Now a witch.';
    t.traits = { age: '24' }; // same value, new object
    t.details = ''; // was missing: empty is the same as missing
    t.ext.wardrobe.items = 4;
    assert.deepEqual(templateChanges(inst, t).sort(), ['description', 'ext:wardrobe']);
    t.height = '170';
    assert.ok(templateChanges(inst, t).includes('profile'));
    assert.deepEqual(templateChanges(null, t), []);
});

test('templateChanges: an extension that was on the card and is gone counts as a change', () => {
    const t = card();
    const inst = instanceFromTemplate(t);
    delete t.ext.wardrobe;
    assert.deepEqual(templateChanges(inst, t), ['ext:wardrobe']);
});

test('syncFromTemplate: pulls only the chosen groups, keeps live state, marks reviewed groups seen', () => {
    const t = card();
    const inst = instanceFromTemplate(t, { postures: ['Standing'] });
    inst.posture = 'Sitting';
    t.name = 'Lily Hart';
    t.description = 'Changed.';
    t.ext.wardrobe = { items: 9 };
    syncFromTemplate(inst, t, ['name', 'ext:wardrobe'], ['name', 'ext:wardrobe', 'description']);
    assert.equal(inst.name, 'Lily Hart');
    assert.equal(inst.description, 'A barmaid.', 'not chosen: kept');
    assert.deepEqual(inst.ext.wardrobe, { items: 9 });
    assert.equal(inst.posture, 'Sitting', 'live state is never synced');
    assert.deepEqual(templateChanges(inst, t), [], 'description was reviewed: no longer a change');
    t.ext.wardrobe.items = 10;
    assert.equal(inst.ext.wardrobe.items, 9, 'deep copy');
});

test('syncFromTemplate: a field removed on the template is removed on the instance', () => {
    const t = card();
    t.details = 'x';
    const inst = instanceFromTemplate(t);
    delete t.details;
    delete t.ext.wardrobe;
    syncFromTemplate(inst, t, ['details', 'ext:wardrobe']);
    assert.equal('details' in inst, false);
    assert.equal('wardrobe' in inst.ext, false);
    assert.equal('ext:wardrobe' in inst.templateSync, false);
    assert.deepEqual(templateChanges(inst, t), []);
});

test('templateFingerprints: stable for equal values regardless of key order', () => {
    const a = templateFingerprints({ traits: { a: 1, b: 2 } });
    const b = templateFingerprints({ traits: { b: 2, a: 1 } });
    assert.equal(a.traits, b.traits);
    assert.notEqual(a.traits, templateFingerprints({ traits: { a: 1, b: 3 } }).traits);
});

test('templateFromInstance: a card from a temporary character, without link, live state or story data; a deep copy', () => {
    const scene = emptyScene();
    const { instance } = addTemporary(scene, { ...card(), portrait: 'lily.png' }, { postures: ['Standing'], states: ['Calm'], cast: 'main' });
    Object.assign(instance, { feelings: 'Tired.', dead: false, details: 'Changed in chat.' });
    const t = templateFromInstance(instance, { id: 'lily_2', folder: 'Inn' });
    for (const k of INSTANCE_ONLY_KEYS) assert.equal(k in t, false, k);
    assert.equal(t.id, 'lily_2');
    assert.equal(t.folder, 'Inn');
    assert.equal(t.details, 'Changed in chat.');
    assert.equal(t.portrait, 'lily.png');
    assert.deepEqual(t.outfit.map(x => x.name), ['Apron']);
    assert.deepEqual(t.ext, { wardrobe: { items: 3 } });
    t.traits.age = '99';
    assert.equal(instance.traits.age, '24');
    // the instance linked to its new card has nothing to sync
    assert.deepEqual(templateChanges({ ...instance, templateSync: templateFingerprints(t) }, t), []);
});

test('cardDifferences / syncToTemplate: the chosen groups overwrite the template; the rest and its outfit stay', () => {
    const t = card();
    const inst = instanceFromTemplate(t);
    assert.deepEqual(cardDifferences(inst, t), []);
    Object.assign(inst, { details: 'Met in chat.', traits: { age: '25' }, outfit: [], posture: 'Sitting' });
    inst.ext = { wardrobe: { items: 9 } };
    delete inst.description;
    assert.deepEqual(cardDifferences(inst, t).sort(), ['description', 'details', 'ext:wardrobe', 'traits']);
    syncToTemplate(t, inst, ['details', 'traits', 'description']);
    assert.equal(t.details, 'Met in chat.');
    assert.deepEqual(t.traits, { age: '25' });
    assert.equal('description' in t, false, 'emptied in the chat: emptied on the template');
    assert.deepEqual(t.ext, { wardrobe: { items: 3 } }, 'not chosen');
    assert.deepEqual(t.outfit.map(x => x.name), ['Apron']);
    assert.equal(t.folder, 'Tavern');
    assert.equal('posture' in t, false);
    assert.deepEqual(templateChanges(inst, t), [], 'what was pushed does not show as a template change');
    assert.deepEqual(cardDifferences(inst, t), ['ext:wardrobe']);
    inst.traits.age = '30';
    assert.equal(t.traits.age, '25', 'a deep copy');
});
