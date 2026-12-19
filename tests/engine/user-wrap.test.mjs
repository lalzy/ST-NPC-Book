// The user's message wrapped as a speaker block (src/logic/userWrap.js), for the scene bar's wrap toggle.
import test from 'node:test';
import assert from 'node:assert/strict';
import { USER_SPEAKER_ID, wrapUserMessage } from '../../src/logic/userWrap.js';

test('the message is wrapped in <character_card id="user">', () => {
    assert.equal(USER_SPEAKER_ID, 'user');
    assert.equal(wrapUserMessage('I open the door. "Hello?"'), '<character_card id="user">I open the door. "Hello?"</character_card>');
});

test('multi-line text is kept as written inside the block', () => {
    assert.equal(wrapUserMessage('Line one\n\nLine two'), '<character_card id="user">Line one\n\nLine two</character_card>');
});

test('empty or blank text is not wrapped', () => {
    assert.equal(wrapUserMessage(''), '');
    assert.equal(wrapUserMessage('   \n'), '   \n');
    assert.equal(wrapUserMessage(undefined), '');
});

test('a message that already is a user block is not wrapped twice', () => {
    for (const t of ['<character_card id="user">Hi</character_card>', "<CHARACTER_CARD id='user'>Hi</character_card>", '  <character_card id=user>Hi</character_card>\n']) {
        assert.equal(wrapUserMessage(t), t);
    }
});

test('another speaker\'s block, or a user block with text around it, is wrapped', () => {
    assert.equal(wrapUserMessage('<character_card id="ada">Hi</character_card>'), '<character_card id="user"><character_card id="ada">Hi</character_card></character_card>');
    assert.equal(wrapUserMessage('<character_card id="user">Hi</character_card> and more'), '<character_card id="user"><character_card id="user">Hi</character_card> and more</character_card>');
});
