// Age is a whole number of years: every place a trait is stored keeps only a whole number for "age".
import test from 'node:test';
import assert from 'node:assert/strict';
import { traitValue } from '../../src/logic/traitValue.js';

test('traitValue: age keeps only a whole number of years', () => {
    assert.equal(traitValue('age', '24'), '24');
    assert.equal(traitValue('Age', 41), '41');
    assert.equal(traitValue('age', ' 99999 '), '99999');
    for (const v of ['ancient', 'mid-30s', '24.5', '-3', '', null, undefined, 'about 30']) assert.equal(traitValue('age', v), '', String(v));
});

test('traitValue: other traits stay text', () => {
    assert.equal(traitValue('race', ' forest spirit '), 'forest spirit');
    assert.equal(traitValue('role', 42), '42');
    assert.equal(traitValue('gender', null), '');
});

test('the Age input on a card takes only a whole number', async () => {
    const { traitInputHtml } = await import('../../src/ui/traitInput.js');
    assert.match(traitInputHtml('npcb-ed-trait', 'age', '30', {}), /type="number" min="0" step="1"/);
    assert.doesNotMatch(traitInputHtml('npcb-ed-trait', 'race', 'elf', {}), /type="number"/);
});
