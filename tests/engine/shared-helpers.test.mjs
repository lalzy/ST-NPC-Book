// Helpers NPC Book shares with its own modules and sister extensions: editDistance (logic/text.js, used by matching and
// enum matching) and selectOptions (core/utils.js: the chat editors' <select>s).
import test from 'node:test';
import assert from 'node:assert/strict';
import { editDistance } from '../../src/logic/text.js';
import { selectOptions } from '../../src/core/utils.js';

test('editDistance: exact without a cap; with a cap, max + 1 as soon as it is sure to be more', () => {
    assert.equal(editDistance('kitten', 'sitting'), 3);
    assert.equal(editDistance('', 'abc'), 3);
    assert.equal(editDistance('same', 'same'), 0);
    assert.equal(editDistance('kitten', 'sitting', 3), 3);
    assert.equal(editDistance('kitten', 'sitting', 2), 3);
    assert.equal(editDistance('a', 'abcdef', 1), 2); // lengths alone rule it out
});

test('selectOptions: the current value selected; a value not in the list is put first; escaped', () => {
    assert.equal(selectOptions(['Calm', 'Angry'], 'Angry'), '<option value="Calm" >Calm</option><option value="Angry" selected>Angry</option>');
    assert.equal(selectOptions(['Calm'], 'Old <x>'), '<option value="Old &lt;x&gt;" selected>Old &lt;x&gt;</option><option value="Calm" >Calm</option>');
    assert.equal(selectOptions(['Calm'], ''), '<option value="Calm" >Calm</option>');
});
