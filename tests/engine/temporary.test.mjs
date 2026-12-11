// Temporary characters: cards from JSON definitions (src/logic/cardJson.js) and addTemporary (src/logic/instances.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { CARD_DEFAULTS, cardFromJson } from '../../src/logic/cardJson.js';
import { addTemporary, emptyScene, templateChanges } from '../../src/logic/instances.js';

test('cardFromJson: needs a name; fills the card defaults; copies the definition', () => {
    assert.equal(cardFromJson(null), null);
    assert.equal(cardFromJson([]), null);
    assert.equal(cardFromJson({ id: 'x' }), null);
    assert.equal(cardFromJson({ name: '   ' }), null);
    const def = { name: 'Gate Guard', traits: { role: 'guard' } };
    const { card, renamed } = cardFromJson(def);
    assert.equal(renamed, false);
    assert.equal(card.id, 'gate_guard');
    for (const k of Object.keys(CARD_DEFAULTS)) assert.ok(k in card, k);
    assert.deepEqual(card.traits, { role: 'guard' });
    card.traits.role = 'changed';
    assert.equal(def.traits.role, 'guard');
});

test('cardFromJson: a valid id is kept (lower case), an invalid one comes from the name, a taken one gets _2', () => {
    assert.equal(cardFromJson({ id: 'Bob', name: 'Robert' }).card.id, 'bob');
    assert.equal(cardFromJson({ id: 'not valid!', name: 'Robert Smith' }).card.id, 'robert_smith');
    const taken = new Set(['bob', 'bob_2']);
    const r = cardFromJson({ id: 'bob', name: 'Bob' }, x => taken.has(x));
    assert.equal(r.card.id, 'bob_3');
    assert.equal(r.renamed, true);
});

test('addTemporary: a chat-only instance, in the scene, marked temporary, never a card', () => {
    const scene = emptyScene();
    let hooked = null;
    const r = addTemporary(scene, { id: 'guard', name: 'Gate Guard', description: 'Bored.', folder: 'x', auto: true, created: 1 },
        { postures: ['Standing'], states: ['Calm'], onCreate: (i) => { hooked = i.id; } });
    const inst = r.instance;
    assert.equal(inst.id, 'guard');
    assert.equal(inst.temporary, true);
    assert.equal(inst.instanceOf, 'guard');
    assert.equal(inst.name, 'Gate Guard');
    assert.equal(inst.description, 'Bored.');
    assert.equal(inst.posture, 'Standing');
    assert.equal(inst.state, 'Calm');
    for (const k of ['folder', 'auto', 'created']) assert.equal(k in inst, false, k);
    assert.equal(hooked, 'guard');
    assert.equal(scene.instances.guard, inst);
    assert.deepEqual(scene.active, ['guard']);
    // with no card, there is nothing to sync from
    assert.deepEqual(templateChanges(inst, null), []);
});

test('addTemporary: active false keeps it out of the scene; ids stay free of cards and of the chat', () => {
    const scene = emptyScene();
    const a = addTemporary(scene, { id: 'guard', name: 'Guard' }, { isTaken: x => x === 'guard', active: false });
    assert.equal(a.instance.id, 'guard_2');
    assert.equal(a.renamed, true);
    assert.deepEqual(scene.active, []);
    const b = addTemporary(scene, { id: 'guard_2', name: 'Guard' }, { isTaken: x => x === 'guard' });
    assert.equal(b.instance.id, 'guard_2_2');
    assert.deepEqual(scene.active, ['guard_2_2']);
    assert.equal(addTemporary(scene, { id: 'nameless' }), null);
    assert.deepEqual(Object.keys(scene.instances), ['guard_2', 'guard_2_2']);
});

test('addTemporary: the definition\'s outfit becomes what it wears', () => {
    const scene = emptyScene();
    const { instance } = addTemporary(scene, { name: 'Maid', outfit: [{ id: 'apron', name: 'Apron', slots: ['upper_outer'] }] });
    assert.deepEqual(instance.outfit.map(x => x.name), ['Apron']);
    assert.equal(instance.dressed, true);
});

test('addTemporary: cast "main" is kept on the instance; none given means support (no cast)', () => {
    const scene = emptyScene();
    assert.equal(addTemporary(scene, { name: 'Hal' }, { cast: 'main' }).instance.cast, 'main');
    assert.equal('cast' in addTemporary(scene, { name: 'Pip' }).instance, false);
});

test('addTemporary: top-level Identity keys go into traits', () => {
    const scene = emptyScene();
    const { instance } = addTemporary(scene, { name: 'Hal', Gender: 'male', role: 'guard captain', traits: { race: 'human' }, height: '190 cm' },
        { traitKeys: ['race', 'age', 'gender', 'role'] });
    assert.deepEqual(instance.traits, { race: 'human', gender: 'male', role: 'guard captain' });
    assert.equal('Gender' in instance, false);
    assert.equal('role' in instance, false);
    assert.equal(instance.height, '190 cm');
});
