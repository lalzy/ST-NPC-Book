// String helpers, clothing slots and card profile fields (src/logic/text.js, slots.js, profile.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { normalize, slugify, uniqueId, ID_PATTERN, pickEnum, cleanId, normColor } from '../../src/logic/text.js';
import { SLOTS, STACKING_SLOTS, normalizeSlot, normalizeSlots, inferSlots } from '../../src/logic/slots.js';
import { defaultPronouns, profileFromEntry, PROFILE_TRAIT_KEYS } from '../../src/logic/profile.js';

test('normalize: lower case, accents dropped, punctuation to spaces, spaces collapsed', () => {
    assert.equal(normalize('  Élodie  O\'Brien!! '), 'elodie o brien');
    assert.equal(normalize('Zoë-Ann_Smith'), 'zoe-ann_smith');
    assert.equal(normalize(null), '');
    assert.equal(normalize(42), '42');
});

test('slugify: words joined with _, only a-z0-9_, never empty', () => {
    assert.equal(slugify('Old Man Jenkins'), 'old_man_jenkins');
    assert.equal(slugify('Zoë-Ann'), 'zoe_ann');
    assert.equal(slugify('  --  '), 'npc');
    assert.equal(slugify('!!!'), 'npc');
    assert.ok(ID_PATTERN.test(slugify('Any Name 3')));
});

test('uniqueId: the slug when free, else _2, _3… until free', () => {
    const taken = new Set(['bob', 'bob_2']);
    assert.equal(uniqueId('Alice', id => taken.has(id)), 'alice');
    assert.equal(uniqueId('Bob', id => taken.has(id)), 'bob_3');
});

test('ID_PATTERN: starts with a letter or digit, then a-z0-9_-', () => {
    assert.ok(ID_PATTERN.test('goblin_2'));
    assert.ok(ID_PATTERN.test('9lives'));
    assert.ok(!ID_PATTERN.test('_x'));
    assert.ok(!ID_PATTERN.test('Bob'));
    assert.ok(!ID_PATTERN.test('a b'));
});

test('pickEnum: the list entry that normalizes the same, else the fallback', () => {
    const list = ['Standing', 'Sitting down'];
    assert.equal(pickEnum('standing', list, 'x'), 'Standing');
    assert.equal(pickEnum('  SITTING   DOWN ', list, 'x'), 'Sitting down');
    assert.equal(pickEnum('lying', list, 'x'), 'x');
    assert.equal(pickEnum('', list, 'x'), 'x');
    assert.equal(pickEnum(null, list, 'x'), 'x');
    assert.equal(pickEnum('a', null, 'x'), 'x');
});

test('cleanId: lower case, stray punctuation at both ends removed, inner kept', () => {
    assert.equal(cleanId('-ArchMageTaxon-'), 'archmagetaxon');
    assert.equal(cleanId(' "bob_2". '), 'bob_2');
    assert.equal(cleanId('a-b'), 'a-b');
    assert.equal(cleanId(undefined), '');
});

test('normColor: #rrggbb from 6/3-digit hex (with or without #), rgb()/rgba(), quotes; else ""', () => {
    assert.equal(normColor('#AABBCC'), '#aabbcc');
    assert.equal(normColor('abc'), '#aabbcc');
    assert.equal(normColor('#fA0'), '#ffaa00');
    assert.equal(normColor('"#123456"'), '#123456');
    assert.equal(normColor('rgb(255, 0, 16)'), '#ff0010');
    assert.equal(normColor('rgba(1,2,3,0.5)'), '#010203');
    assert.equal(normColor('red'), '');
    assert.equal(normColor('#12345'), '');
    assert.equal(normColor(null), '');
});

test('SLOTS: 16 slots, keys unique; piercings and other stack', () => {
    assert.equal(SLOTS.length, 16);
    assert.equal(new Set(SLOTS.map(s => s.key)).size, 16);
    assert.deepEqual([...STACKING_SLOTS].sort(), ['other', 'piercings']);
});

test('normalizeSlot: keys, aliases, and "upper/lower/feet + inner/outer" in any order; unknown → null', () => {
    assert.equal(normalizeSlot('upper_outer'), 'upper_outer');
    assert.equal(normalizeSlot('Feet (inner)'), 'feet_inner');
    assert.equal(normalizeSlot('outer upper'), 'upper_outer');
    assert.equal(normalizeSlot('bottom-outer'), 'lower_outer');
    assert.equal(normalizeSlot('top inner'), 'upper_inner');
    assert.equal(normalizeSlot('legs underwear'), 'lower_inner');
    assert.equal(normalizeSlot('hat'), 'head');
    assert.equal(normalizeSlot('boots'), 'feet_outer');
    assert.equal(normalizeSlot('panties'), 'lower_inner');
    assert.equal(normalizeSlot('cloak'), 'cover');
    assert.equal(normalizeSlot('tail'), null);
});

test('normalizeSlots: a list or one value, deduplicated, unknown dropped; nothing left → ["other"]', () => {
    assert.deepEqual(normalizeSlots(['hat', 'head', 'boots']), ['head', 'feet_outer']);
    assert.deepEqual(normalizeSlots('gloves'), ['hands']);
    assert.deepEqual(normalizeSlots(['tail']), ['other']);
    assert.deepEqual(normalizeSlots(null), ['other']);
});

test('inferSlots: piercings and hair ties first, then the last word that names a slot, dresses cover upper + lower', () => {
    assert.deepEqual(inferSlots('Silver nose ring'), ['piercings']);
    assert.deepEqual(inferSlots('Gold earrings'), ['piercings']);
    assert.deepEqual(inferSlots('Red hair ribbon'), ['hair']);
    assert.deepEqual(inferSlots('Leather riding boots'), ['feet_outer']);
    assert.deepEqual(inferSlots('Wool socks'), ['feet_inner']);
    assert.deepEqual(inferSlots('Shirt collar pin'), ['neck'], 'the last slot word wins (collar)');
    assert.deepEqual(inferSlots('Blue silk dress'), ['upper_outer', 'lower_outer']);
    assert.deepEqual(inferSlots('Strange thing'), ['other']);
});

test('defaultPronouns: from the gender words; anything else → ""', () => {
    assert.equal(defaultPronouns('Female'), 'she/her');
    assert.equal(defaultPronouns('young woman'), 'she/her');
    assert.equal(defaultPronouns('M'), 'he/him');
    assert.equal(defaultPronouns('man'), 'he/him');
    assert.equal(defaultPronouns('non-binary'), '');
    assert.equal(defaultPronouns(undefined), '');
});

test('profileFromEntry: top level first, then traits; alternate keys; pronouns fall back to the gender', () => {
    const p = profileFromEntry({ height: ' 180 cm ', traits: { Gender: 'female', orientation: 'bi', sexualExperience: 'some' } });
    assert.deepEqual(p, { height: '180 cm', pronouns: 'she/her', sexuality: 'bi', sexualExperience: 'some' });
    const q = profileFromEntry({ pronouns: 'they/them', sexual_orientation: 'gay', traits: { gender: 'male', height: '170' } });
    assert.equal(q.pronouns, 'they/them', 'given pronouns win over the gender');
    assert.equal(q.sexuality, 'gay');
    assert.equal(q.height, '170');
    assert.deepEqual(profileFromEntry(null), { height: '', pronouns: '', sexuality: '', sexualExperience: '' });
    assert.ok(PROFILE_TRAIT_KEYS.has('sexual_orientation'));
});
