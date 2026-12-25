// Applying a tracker block to the scene (src/logic/trackerApply.js): arrivals, changes, departures, deaths, new NPCs,
// user choices, limits, clothing and the lookups the user decides on.
import test from 'node:test';
import assert from 'node:assert/strict';
import { nameMentioned } from '../../src/logic/rename.js';
import { applyTracker, findLookups, isTempId, isDead } from '../../src/logic/trackerApply.js';
import { emptyScene } from '../../src/logic/instances.js';

const P = ['Standing', 'Sitting', 'Lying down'];
const S = ['Calm', 'Happy', 'Angry'];
const card = (id, name, traits = {}) => ({ id, name, description: '', traits, outfit: [] });
const library = () => ({ lily: card('lily', 'Lily', { gender: 'female', role: 'barmaid' }), tom: card('tom', 'Tom', { gender: 'male', role: 'wizard' }) });
const base = (more = {}) => ({ library: library(), threshold: 0.5, numericTolerance: 2, postures: P, states: S, ...more });
const actions = (r) => r.log.map(l => `${l.id ?? l.name}:${l.action}`);

test('isTempId / isDead', () => {
    for (const x of ['to_be_allocated', 'TO_BE_ALLOCATED_2', 'to_be_allocated-3', 'to_be_allocated4']) assert.equal(isTempId(x), true, x);
    for (const x of ['to_be', 'lily', '', null]) assert.equal(isTempId(x), false, String(x));
    assert.equal(isDead({ dead: true }), true);
    assert.equal(isDead({ state: 'Slain' }), true);
    assert.equal(isDead({ posture: 'lifeless' }), true);
    assert.equal(isDead({ status: 'dead tired' }), false, 'the whole word only');
    assert.equal(isDead({ dead: { x: 1 } }), false);
    assert.equal(isDead({}), false);
});

test('a known template arrives: an instance is made, active, with posture / state / feelings from the entry', () => {
    const r = applyTracker([{ id: 'lily', posture: 'sits at the bar', state: 'grinning', feelings: ' glad to see you ' }], emptyScene(), base());
    assert.deepEqual(r.scene.active, ['lily']);
    const l = r.scene.instances.lily;
    assert.deepEqual([l.posture, l.state, l.feelings], ['Sitting', 'Happy', 'glad to see you']);
    assert.deepEqual(actions(r), ['lily:arrived']);
    assert.deepEqual(r.ids, ['lily']);
    assert.equal(r.created.length, 0);
});

test('an entry lists changes only: unmentioned fields and characters stay as they were', () => {
    let r = applyTracker([{ id: 'lily', posture: 'sitting', state: 'happy' }, { id: 'tom' }], emptyScene(), base());
    r = applyTracker([{ id: 'lily', state: 'angry' }], r.scene, base());
    assert.equal(r.scene.instances.lily.posture, 'Sitting');
    assert.equal(r.scene.instances.lily.state, 'Angry');
    assert.deepEqual(r.scene.active, ['lily', 'tom']);
    assert.deepEqual(actions(r), ['lily:changed']);
});

test('leaving deactivates but keeps the instance; coming back is a return with the same live state', () => {
    let r = applyTracker([{ id: 'lily', posture: 'sitting' }], emptyScene(), base());
    r = applyTracker([{ id: 'lily', left: true }], r.scene, base());
    assert.deepEqual(r.scene.active, []);
    assert.ok(r.scene.instances.lily);
    assert.deepEqual(actions(r), ['lily:left']);
    for (const e of [{ status: 'leaves' }, { present: false }, { gone: true }, { action: 'exited' }]) {
        const s = applyTracker([{ id: 'lily' }], emptyScene(), base()).scene;
        assert.deepEqual(applyTracker([{ id: 'lily', ...e }], s, base()).scene.active, [], JSON.stringify(e));
    }
    r = applyTracker([{ id: 'lily' }], r.scene, base());
    assert.deepEqual(actions(r), ['lily:returned']);
    assert.equal(r.scene.instances.lily.posture, 'Sitting');
});

test('death: leaves the scene for good (kept, dead); a dead one does not walk back in unless alive again', () => {
    let r = applyTracker([{ id: 'tom' }], emptyScene(), base());
    r = applyTracker([{ id: 'tom', state: 'dead' }], r.scene, base());
    assert.deepEqual(r.scene.active, []);
    assert.equal(r.scene.instances.tom.dead, true);
    assert.deepEqual(actions(r), ['tom:died']);
    r = applyTracker([{ id: 'tom', posture: 'standing' }], r.scene, base());
    assert.deepEqual(actions(r), ['tom:skipped-dead']);
    assert.deepEqual(r.scene.active, []);
    r = applyTracker([{ id: 'tom', alive: true }], r.scene, base());
    assert.deepEqual(r.scene.active, ['tom']);
    assert.equal(r.scene.instances.tom.dead, false);
});

test('a new character: a template is created (traits, profile fields apart, clothing), then its instance', () => {
    const entry = { id: 'to_be_allocated', name: 'Old Greta', description: 'A herbalist.', traits: { Age: '70', 'Hair Color': 'grey', height: '150 cm', gender: 'female' }, outfit: ['shawl', 'boots'] };
    const r = applyTracker([entry], emptyScene(), base({ traitKeys: ['role'] }));
    assert.equal(r.created.length, 1);
    const t = r.created[0];
    assert.equal(t.id, 'old_greta');
    assert.deepEqual(t.traits, { role: '', age: '70', hair_color: 'grey', gender: 'female' });
    assert.equal(t.height, '150 cm', 'profile field, not an identity trait');
    assert.equal(t.pronouns, 'she/her');
    assert.deepEqual(t.outfit.map(w => w.name), ['shawl', 'boots']);
    assert.equal(t.dressed, true);
    assert.equal(t.auto, true);
    assert.equal(t.details, 'A herbalist.');
    assert.deepEqual(r.scene.active, ['old_greta']);
    assert.deepEqual(r.createdEntries.map(e => [e.id, e.name]), [['', 'Old Greta']], 'the entry as applied: the placeholder id cleared');
    assert.deepEqual(actions(r), ['old_greta:created']);
});

test('a new character without a name gets one from its id; ids never collide with the library', () => {
    const r = applyTracker([{ id: 'gate_guard' }, { name: 'Lily', traits: { role: 'blacksmith' } }], emptyScene(), base());
    assert.equal(r.created[0].name, 'Gate Guard');
    assert.equal(r.created[1].id, 'lily_2', 'Lily the blacksmith is not the barmaid');
});

test('a male "Lily" is not the female Lily card', () => {
    const r = applyTracker([{ name: 'Lily', traits: { gender: 'male' } }], emptyScene(), base());
    assert.equal(r.created[0]?.id, 'lily_2');
});

test('autoCreate off: unknown characters are skipped; maxNew limits new ones per block', () => {
    let r = applyTracker([{ name: 'Nobody' }], emptyScene(), base({ autoCreate: false }));
    assert.deepEqual(r.scene.active, []);
    assert.deepEqual(actions(r), ['Nobody:skipped']);
    r = applyTracker([{ name: 'A1' }, { name: 'A2' }, { name: 'A3' }], emptyScene(), base({ maxNew: 2 }));
    assert.equal(r.created.length, 2);
    assert.deepEqual(r.skipped, ['A3']);
});

test('excluded names (the user / main character) and empty entries are ignored', () => {
    const r = applyTracker([{ name: 'Svenn' }, {}, null, 'x', { id: '' }], emptyScene(), base({ excludeNames: ['svenn'] }));
    assert.deepEqual(r.scene.active, []);
    assert.deepEqual(r.log, []);
});

test('choices: link uses the picked character; create makes a new one even with autoCreate off', () => {
    let r = applyTracker([{ name: 'The barmaid' }], emptyScene(), base({ choices: [{ link: 'lily' }] }));
    assert.deepEqual(r.scene.active, ['lily']);
    assert.equal(r.log[0].reason, 'user-picked');
    r = applyTracker([{ name: 'Lily' }], emptyScene(), base({ autoCreate: false, choices: [{ create: true }] }));
    assert.equal(r.created[0].id, 'lily_2');
});

test('repeatable: a new one of a kind already in the scene is another instance; an update is the same one', () => {
    const repeatable = (c) => (c?.instanceOf ?? c?.id) === 'tom';
    let r = applyTracker([{ id: 'tom' }], emptyScene(), base({ repeatable }));
    r = applyTracker([{ name: 'Tom', new: 'true' }], r.scene, base({ repeatable }));
    assert.deepEqual(r.scene.active, ['tom', 'tom_2']);
    assert.equal(r.scene.instances.tom_2.instanceOf, 'tom');
    assert.equal(r.log[0].action, 'arrived');
});

test('outfit changes on a known character: catalog, strict rejection, new clothing logged', () => {
    let r = applyTracker([{ id: 'lily', outfit: ['apron'] }], emptyScene(), base());
    assert.deepEqual(r.scene.instances.lily.outfit.map(w => w.name), ['apron']);
    assert.ok(r.log.some(l => l.action === 'clothing-new'));
    assert.equal(r.scene.instances.lily.dressed, true);
    const catalogFor = () => ({ items: [{ id: 'gown', name: 'Gown', slots: ['upper_outer', 'lower_outer'] }], strict: true });
    r = applyTracker([{ id: 'lily', outfit: { wear: ['Gown', 'crown'] } }], r.scene, base({ catalogFor }));
    assert.deepEqual(r.scene.instances.lily.outfit.map(w => w.name), ['Gown'], 'the gown covers the apron\'s slot');
    assert.deepEqual(r.log.find(l => l.action === 'outfit-rejected').items, ['crown']);
});

test('prepareNew and onEntry hooks run; onCreate is passed to new instances', () => {
    const seen = [];
    const r = applyTracker([{ name: 'Mira' }, { id: 'lily' }], emptyScene(), base({
        prepareNew: (t) => { t.ext = { x: 1 }; },
        onEntry: (inst, entry, { isNew }) => seen.push([inst.id, isNew]),
        onCreate: (inst) => { inst.made = true; },
    }));
    assert.deepEqual(r.scene.instances.mira.ext, { x: 1 });
    assert.deepEqual(seen, [['mira', true], ['lily', false]]);
    assert.equal(r.scene.instances.lily.made, true);
});

test('the previous scene is never changed (a copy is returned)', () => {
    const prev = applyTracker([{ id: 'lily' }], emptyScene(), base()).scene;
    const snapshot = JSON.stringify(prev);
    applyTracker([{ id: 'lily', left: true }, { name: 'New' }], prev, base());
    assert.equal(JSON.stringify(prev), snapshot);
});

test('findLookups: someone the LLM brought in who is not an instance gets candidates; known ones are skipped', () => {
    const scene = applyTracker([{ id: 'lily' }], emptyScene(), base()).scene;
    const { lookups, unmatched } = findLookups([
        { id: 'lily', name: 'Lily' }, // already an instance
        { name: 'Lilly' }, // close name to the instance
        { name: 'Wizard' }, // role → the unused template tom
        { name: 'Zed Quux' }, // nothing close
        { name: 'Lily', left: true }, // leaving: skipped
    ], scene, { library: library(), threshold: 0.5, numericTolerance: 2 });
    assert.deepEqual(lookups.map(l => [l.index, l.source, l.candidates[0].id]), [[1, 'instance', 'lily'], [2, 'template', 'tom']]);
    assert.deepEqual(unmatched, [3]);
});

test('findLookups: a name the story already used only takes name matches; a matcher of its own is used as is', () => {
    const { lookups, unmatched } = findLookups([{ name: 'Wizard' }], emptyScene(), { library: library(), threshold: 0.5, numericTolerance: 2, isSpecified: () => true });
    assert.deepEqual(lookups, []);
    assert.deepEqual(unmatched, [0]);
    const own = findLookups([{ name: 'Goblin' }], emptyScene(), { library: library(), threshold: 0.5, numericTolerance: 2, matcherFor: () => () => [{ id: 'tom', score: 1, name: 0 }] });
    assert.equal(own.lookups[0].candidates[0].id, 'tom');
});

test('findLookups: a role-named newcomer is asked about even when the story used that word before', () => {
    const cards = {
        bob: { id: 'bob', name: 'Bob Miller', traits: { gender: 'male', role: 'Innkeeper' } },
        hal: { id: 'hal', name: 'Hal', traits: { gender: 'male', role: 'Gate Guard' } },
    };
    const ask = (name, role, earlier) => findLookups([{ id: 'to_be_allocated', name, new: true, traits: { gender: 'male', role } }], emptyScene(),
        { library: cards, threshold: 0.5, numericTolerance: 2, isSpecified: (n) => nameMentioned(n, earlier) }).lookups;
    for (const [name, role, earlier, id] of [
        ['The Innkeeper', 'innkeeper', 'I walk to the door.', 'bob'],
        ['Innkeeper', 'innkeeper', 'I ask the innkeeper for a room.', 'bob'],
        ['Gate Guard', 'gate guard', 'We reach the gate.', 'hal'],
    ]) {
        const [lk] = ask(name, role, [earlier]);
        assert.equal(lk?.candidates[0].id, id, name);
        assert.equal(lk.specified, false);
        assert.equal(lk.roleNamed, true);
    }
    // a personal name the story used is still that person: no role-only stand-in
    assert.deepEqual(ask('Aldous', 'innkeeper', ['I look for Aldous.']), []);
});
