// Repeatable cards (API 22): several instances of one card in a scene. node --test tests/repeatable.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { applyTracker, findLookups } from '../../src/logic/trackerApply.js';
import { emptyScene } from '../../src/logic/instances.js';

const goblin = { id: 'goblin', name: 'Goblin', description: 'a goblin', traits: {}, outfit: [] };
const bob = { id: 'bob', name: 'Bob', description: 'a man', traits: {}, outfit: [] };
const library = { goblin, bob };
const repeatable = (card) => (card?.instanceOf ?? card?.id) === 'goblin';
const opts = { library, threshold: 0.5, numericTolerance: 2, postures: [], states: [], repeatable };

test('three new goblins in one reply: three instances of the one card', () => {
    const r = applyTracker([{ name: 'Goblin', new: true }, { name: 'Goblin', new: true }, { name: 'Goblin', new: true }], emptyScene(), opts);
    assert.deepEqual(r.scene.active, ['goblin', 'goblin_2', 'goblin_3']);
    for (const id of r.scene.active) assert.equal(r.scene.instances[id].instanceOf, 'goblin');
    assert.equal(r.scene.instances.goblin_3.id, 'goblin_3');
    assert.equal(r.created.length, 0, 'no new cards');
});

test('a new goblin when one is already there: another one; a goblin update (not new) is the same one', () => {
    let r = applyTracker([{ name: 'Goblin', new: true }], emptyScene(), opts);
    r = applyTracker([{ name: 'Goblin', new: true }], r.scene, opts);
    assert.deepEqual(r.scene.active, ['goblin', 'goblin_2']);
    r = applyTracker([{ id: 'goblin_2', name: 'Goblin', posture: 'x' }], r.scene, opts);
    assert.deepEqual(r.scene.active, ['goblin', 'goblin_2']);
});

test('a card that is not repeatable stays one: a new Bob is the Bob already there', () => {
    let r = applyTracker([{ name: 'Bob', new: true }], emptyScene(), opts);
    r = applyTracker([{ name: 'Bob', new: true }], r.scene, opts);
    assert.deepEqual(r.scene.active, ['bob']);
});

test('no question is asked for another goblin', () => {
    const r = applyTracker([{ name: 'Goblin', new: true }], emptyScene(), opts);
    const { lookups } = findLookups([{ name: 'Goblin', new: true }], r.scene, { ...opts, minScore: 0.5 });
    assert.equal(lookups.length, 0);
});
