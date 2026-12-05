// Loose enum matching (src/logic/enumMatch.js): free text the model wrote → the closest list entry.
import test from 'node:test';
import assert from 'node:assert/strict';
import { stem, concept, closestEnum } from '../../src/logic/enumMatch.js';
import { DEFAULTS } from '../../src/constants.js';

const P = DEFAULTS.postures;
const S = DEFAULTS.states;

test('stem: sits / sitting / sitted agree; short words kept', () => {
    assert.equal(stem('sits'), 'sit');
    assert.equal(stem('sitting'), 'sit');
    assert.equal(stem('cries'), 'cry');
    assert.equal(stem('boxes'), 'box');
    assert.equal(stem('smiling'), 'smil');
    assert.equal(stem('smile'), 'smil');
    assert.equal(stem('sat'), 'sat');
    assert.equal(stem(''), '');
});

test('concept: synonyms fold into the first word of their group', () => {
    assert.equal(concept('perched'), 'sit');
    assert.equal(concept('seated'), 'sit');
    assert.equal(concept('grinning'), concept('happy'));
    assert.equal(concept('zzzq'), 'zzzq');
});

test('closestEnum: exact (normalized) wins; empty value or list → fallback', () => {
    assert.equal(closestEnum('  sitting ', P, 'x'), 'Sitting');
    assert.equal(closestEnum('', P, 'x'), 'x');
    assert.equal(closestEnum(null, P, 'x'), 'x');
    assert.equal(closestEnum('sitting', [], 'x'), 'x');
    assert.equal(closestEnum('sitting', ['', null], 'x'), 'x');
});

test('closestEnum: postures from free text', () => {
    assert.equal(closestEnum('sits majestically on the throne', P, ''), 'Sitting');
    assert.equal(closestEnum('perched on a stool', P, ''), 'Sitting');
    assert.equal(closestEnum('lies on the bed', P, ''), 'Lying down');
    assert.equal(closestEnum('kneels before the king', P, ''), 'Kneeling');
});

test('closestEnum: states from free text and synonyms', () => {
    assert.equal(closestEnum('grinning widely', S, ''), 'Happy');
    assert.equal(closestEnum('intrigued', S, ''), 'Curious');
});

test('closestEnum: a negated word is ignored ("not sitting")', () => {
    assert.equal(closestEnum('not sitting, standing up', P, ''), 'Standing');
    assert.equal(closestEnum('not sitting', P, 'none'), 'none');
});

test('closestEnum: typos and shared prefixes still match; nothing close → fallback', () => {
    assert.equal(closestEnum('kneeeling', P, ''), 'Kneeling');
    assert.equal(closestEnum('crouched low', P, ''), 'Crouching');
    assert.equal(closestEnum('purple elephant', P, 'none'), 'none');
});

test('closestEnum: a tie goes to the word that comes first in the value', () => {
    assert.equal(closestEnum('sitting then standing', ['Standing', 'Sitting'], ''), 'Sitting');
    assert.equal(closestEnum('standing then sitting', ['Sitting', 'Standing'], ''), 'Standing');
});

test('closestEnum: works on any list the user sets (not only the defaults)', () => {
    assert.equal(closestEnum('hovering above the ground', ['Grounded', 'Floating'], ''), 'Floating');
    assert.equal(closestEnum('Blushing deeply', ['Blushing', 'Pale'], ''), 'Blushing');
});
