// Main cast / support characters and off-scene mentions (src/logic/cast.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { CAST_TYPES, MENTION_DEPTH, castTypeOf, isMainCast, knownNpcLine, mentionedOffScene, phraseMentioned } from '../../src/logic/cast.js';

test('castTypeOf: main / support in any case, else null', () => {
    assert.deepEqual(CAST_TYPES, ['main', 'support']);
    assert.equal(castTypeOf('main'), 'main');
    assert.equal(castTypeOf(' Support '), 'support');
    assert.equal(castTypeOf('extra'), null);
    assert.equal(castTypeOf(undefined), null);
    assert.equal(MENTION_DEPTH, 4);
});

test('isMainCast: only cast "main"; anything else is support', () => {
    assert.equal(isMainCast({ cast: 'main' }), true);
    assert.equal(isMainCast({ cast: 'support' }), false);
    assert.equal(isMainCast({}), false);
    assert.equal(isMainCast(null), false);
});

test('knownNpcLine: NPC: ID, Name, Role (no Role part without a role)', () => {
    assert.equal(knownNpcLine({ id: 'town_guard_hal', name: 'Hal' }, 'guard captain'), 'NPC: ID: town_guard_hal, Name: Hal, Role: guard captain');
    assert.equal(knownNpcLine({ id: 'pip', name: 'Pip' }, '  '), 'NPC: ID: pip, Name: Pip');
    assert.equal(knownNpcLine({ id: 'pip' }), 'NPC: ID: pip, Name: pip');
});

test('phraseMentioned: the whole phrase, any case, not inside a word', () => {
    assert.equal(phraseMentioned('guard captain', ['The Guard  Captain frowns.']), true);
    assert.equal(phraseMentioned('guard captain', ['A guard walks by.']), false);
    assert.equal(phraseMentioned('guard', ['The guards walk by.']), false);
    assert.equal(phraseMentioned('', ['anything']), false);
});

test('mentionedOffScene: out of the scene, alive, named by name or role', () => {
    const scene = {
        instances: {
            hal: { id: 'hal', name: 'Hal Brenner', traits: { role: 'guard captain' } },
            mira: { id: 'mira', name: 'Mira', traits: { role: 'herbalist' } },
            tom: { id: 'tom', name: 'Tom', traits: {} },
            ghost: { id: 'ghost', name: 'Old Ned', dead: true },
            here: { id: 'here', name: 'Hal', traits: {} },
        },
        active: ['here'],
    };
    const ids = (texts, roleOf) => mentionedOffScene(scene, texts, roleOf).map(i => i.id);
    assert.deepEqual(ids(['You ask about Hal.']), ['hal']);
    assert.deepEqual(ids(['Find the herbalist!']), ['mira']);
    assert.deepEqual(ids(['Old Ned is gone, and Tom waits.']), ['tom']);
    assert.deepEqual(ids(['Nobody here.']), []);
    assert.deepEqual(ids(['The smith nods.'], (i) => (i.id === 'tom' ? 'smith' : '')), ['tom']);
});
