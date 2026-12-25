// Identity matching (src/logic/matching.js): trait scores, entry resolution, name similarity, candidates.
import test from 'node:test';
import assert from 'node:assert/strict';
import { traitScore, resolveEntry, resolveRef, nameSimilarity, identityCandidates, isRoleName } from '../../src/logic/matching.js';

const lily = { id: 'lily', name: 'Lily Hart', description: 'A young barmaid with red hair.', traits: { age: '24', gender: 'female', role: 'Barmaid' } };
const lily2 = { id: 'lily_2', name: 'Lily Hart', description: 'An old witch.', traits: { age: '70', gender: 'female', role: 'Witch' } };
const rhea = { id: 'rhea', name: 'Captain Rhea', description: 'Leads the guard.', traits: { gender: 'female', role: 'Guard Captain' } };
const tom = { id: 'tom', name: 'Tom', description: 'A court wizard.', traits: { gender: 'male', role: 'Court Wizard' } };
const library = { lily, lily_2: lily2, rhea, tom };

test('traitScore: null with nothing reported; numbers within tolerance; words; description used for unknown keys', () => {
    assert.equal(traitScore(lily, {}), null);
    assert.equal(traitScore(lily, { id: 'x', name: 'y', age: '' }), null, 'id / name / empty never count');
    assert.equal(traitScore(lily, { age: '25' }), 1, '25 vs 24 within ±2');
    assert.equal(traitScore(lily, { age: '30' }), 0);
    assert.equal(traitScore(lily, { age: '30' }, { numericTolerance: 10 }), 1);
    assert.equal(traitScore(lily, { gender: 'Female', role: 'witch' }), 0.5);
    assert.equal(traitScore(lily, { hair: 'red' }), 1, 'not a trait: found in the description');
    assert.equal(traitScore(lily, { hair: 'blonde' }), 0);
});

test('resolveEntry: a present id wins without a data check', () => {
    assert.deepEqual(resolveEntry({ id: 'LILY', traits: { age: '70' } }, { library, presentIds: ['lily'] }), { id: 'lily', reason: 'present-id', score: null });
});

test('resolveEntry: no id or name match → a new character', () => {
    assert.deepEqual(resolveEntry({ name: 'Nobody' }, { library }), { id: null, reason: 'no-id-or-name-match', score: null });
});

test('resolveEntry: an id match with no data is accepted; a name match with no data is the first by name', () => {
    assert.equal(resolveEntry({ id: 'tom' }, { library }).reason, 'id-no-data');
    const r = resolveEntry({ name: 'lily hart' }, { library });
    assert.equal(r.reason, 'name-no-data');
    assert.equal(r.id, 'lily');
});

test('resolveEntry: two cards with the same name → the one whose data matches; data below the threshold → new', () => {
    assert.deepEqual(resolveEntry({ name: 'Lily Hart', traits: { age: '71', role: 'witch' } }, { library }), { id: 'lily_2', reason: 'name+data', score: 1 });
    assert.equal(resolveEntry({ name: 'Lily Hart', traits: { age: '24' } }, { library }).id, 'lily');
    assert.deepEqual(resolveEntry({ name: 'Tom', traits: { age: '5', role: 'baker' } }, { library }), { id: null, reason: 'data-mismatch', score: 0 });
});

test('resolveEntry: a present character with the same name is preferred', () => {
    const r = resolveEntry({ name: 'Lily Hart' }, { library, presentIds: ['lily_2'] });
    assert.equal(r.id, 'lily_2');
    assert.equal(r.reason, 'name-no-data');
});

test('resolveRef: id first (case-insensitive), then exact name, else null', () => {
    assert.equal(resolveRef('TOM', library), 'tom');
    assert.equal(resolveRef('captain rhea', library), 'rhea');
    assert.equal(resolveRef('Rhea', library), 'rhea', 'the id rhea');
    assert.equal(resolveRef('Captain', library), null, 'no partial names');
    assert.equal(resolveRef('x', null), null);
});

test('nameSimilarity: same → 1, spelling variants high, partial names a bit lower, unrelated low', () => {
    assert.equal(nameSimilarity('Lily', 'lily'), 1);
    assert.ok(nameSimilarity('Lily', 'Lilly') >= 0.8);
    const partial = nameSimilarity('Lilly', 'Lilly Hart');
    assert.ok(partial >= 0.9 && partial < 1, String(partial));
    assert.ok(nameSimilarity('Hart Lily', 'Lily Hart') >= 0.9, 'word order');
    assert.ok(nameSimilarity('Bob', 'Zachary') < 0.3);
    assert.equal(nameSimilarity('', 'x'), 0);
});

test('identityCandidates: close names first; the gender rules a card out; role finds a role-named entry', () => {
    const c = identityCandidates({ name: 'Lilly Hart' }, library);
    assert.deepEqual(c.slice(0, 2).map(x => x.id).sort(), ['lily', 'lily_2']);
    assert.ok(c.every(x => x.score <= 1));
    assert.deepEqual(identityCandidates({ name: 'Lily Hart', traits: { gender: 'male' } }, library).map(x => x.id), [], 'female cards ruled out for a male entry');
    const w = identityCandidates({ name: 'Wizard' }, library);
    assert.equal(w[0].id, 'tom', '"Wizard" ~ Court Wizard');
    assert.ok(w[0].score <= 0.85, 'a role-only hit scores at most 0.85');
});

test('identityCandidates: the role in the entry\'s own description counts; limit and min apply', () => {
    const c = identityCandidates({ name: 'Traveling mage', description: 'a court wizard from afar' }, library);
    assert.equal(c[0]?.id, 'tom');
    assert.equal(identityCandidates({ name: 'Lily' }, library, { limit: 1 }).length, 1);
    assert.deepEqual(identityCandidates({ name: 'Lily' }, library, { min: 0.99 }).map(x => x.id), []);
});

test('isRoleName: a name that is the entry\'s own role, not a personal name', () => {
    assert.equal(isRoleName({ name: 'Gate Guard', traits: { role: 'guard' } }), true);
    assert.equal(isRoleName({ name: 'The Innkeeper', role: 'innkeeper' }), true);
    assert.equal(isRoleName({ name: 'Captain Rhea', traits: { role: 'Guard Captain' } }), false);
    assert.equal(isRoleName({ name: 'Lily', traits: { role: 'barmaid' } }), false);
    assert.equal(isRoleName({ name: 'Wizard' }), false, 'no role to compare');
});
