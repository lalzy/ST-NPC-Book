// Setting newNpcsTemporary: where a NEW character from the tracker is stored (src/core/libraries.js, src/logic/trackerApply.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { MODULE } from '../../src/constants.js';
import { newNpcIsTemporary, storeNewCard } from '../../src/core/libraries.js';
import { lib, settings } from '../../src/core/settings.js';
import { emptyScene } from '../../src/logic/instances.js';
import { applyTracker } from '../../src/logic/trackerApply.js';

const extensionSettings = {};
globalThis.SillyTavern = { getContext: () => ({ extensionSettings }) };
const fresh = (own = {}) => { extensionSettings[MODULE] = { library: {}, ...own }; };

/** One new character through the tracker, marked and stored the way generation.js does it. */
function bringIn(owner = null) {
    const r = applyTracker([{ id: 'to_be_allocated', name: 'Mara', new: true, traits: { role: 'herbalist' } }], emptyScene(), {
        library: {}, threshold: 0.5, numericTolerance: 2, postures: ['Standing'], states: ['Calm'], traitKeys: ['role'],
        prepareNew: (t) => { if (newNpcIsTemporary(owner)) t.temporary = true; },
    });
    return { scene: r.scene, where: storeNewCard(r.created[0], owner, r.createdEntries[0]) };
}

test('newNpcsTemporary is on by default', () => {
    fresh();
    assert.equal(settings().newNpcsTemporary, true);
});

test('on: a new NPC is a temporary instance of the chat, in the scene, and not in the NPC Library', () => {
    fresh();
    const { scene, where } = bringIn();
    assert.equal(where, 'temporary');
    assert.equal(scene.instances.mara.temporary, true);
    assert.deepEqual(scene.active, ['mara']);
    assert.deepEqual(lib(), {});
});

test('off: a new NPC is not temporary and goes to the NPC Library', () => {
    fresh({ newNpcsTemporary: false });
    const { scene, where } = bringIn();
    assert.equal(where, 'library');
    assert.equal('temporary' in scene.instances.mara, false);
    assert.equal(lib().mara.name, 'Mara');
    assert.equal('temporary' in lib().mara, false);
});

test('on: a character an extension library claims is stored there, not temporary', () => {
    fresh();
    const cards = {};
    const { scene, where } = bringIn({ id: 'bestiary', templateLibrary: { add: (t) => { cards[t.id] = t; } } });
    assert.equal(where, 'extension');
    assert.equal('temporary' in scene.instances.mara, false);
    assert.equal(cards.mara.name, 'Mara');
    assert.deepEqual(lib(), {});
});
