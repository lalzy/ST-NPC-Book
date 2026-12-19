// The speaker block tag (src/logic/speakerTag.js): the one place its name is written.
import test from 'node:test';
import assert from 'node:assert/strict';
import { SPEAKER_CLOSE, SPEAKER_TAG, speakerOpen } from '../../src/logic/speakerTag.js';
import { DEFAULT_SPEAKER_REMINDER, DEFAULT_SPEAKER_RULE } from '../../src/constants.js';

test('the tag is character_card, written as <character_card id="ID">...</character_card>', () => {
    assert.equal(SPEAKER_TAG, 'character_card');
    assert.equal(speakerOpen('ada'), '<character_card id="ada">');
    assert.equal(SPEAKER_CLOSE, '</character_card>');
});

test('the speaker prompts name the tag and no longer mention <npc id>', () => {
    for (const p of [DEFAULT_SPEAKER_RULE, DEFAULT_SPEAKER_REMINDER]) {
        assert.ok(p.includes('<character_card id="ID">...</character_card>'));
        assert.ok(!/<npc\b/.test(p));
    }
});
