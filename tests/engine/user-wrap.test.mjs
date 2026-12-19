// The user's message wrapped as a speaker block (src/logic/userWrap.js), for the scene bar's wrap toggle.
import test from 'node:test';
import assert from 'node:assert/strict';
import { USER_SPEAKER_ID, wrapUserMessage } from '../../src/logic/userWrap.js';

test('the message is wrapped in <npc id="user">', () => {
    assert.equal(USER_SPEAKER_ID, 'user');
    assert.equal(wrapUserMessage('I open the door. "Hello?"'), '<npc id="user">I open the door. "Hello?"</npc>');
});

test('multi-line text is kept as written inside the block', () => {
    assert.equal(wrapUserMessage('Line one\n\nLine two'), '<npc id="user">Line one\n\nLine two</npc>');
});

test('empty or blank text is not wrapped', () => {
    assert.equal(wrapUserMessage(''), '');
    assert.equal(wrapUserMessage('   \n'), '   \n');
    assert.equal(wrapUserMessage(undefined), '');
});

test('a message that already is a user block is not wrapped twice', () => {
    for (const t of ['<npc id="user">Hi</npc>', "<NPC id='user'>Hi</npc>", '  <npc id=user>Hi</npc>\n']) {
        assert.equal(wrapUserMessage(t), t);
    }
});

test('another speaker\'s block, or a user block with text around it, is wrapped', () => {
    assert.equal(wrapUserMessage('<npc id="ada">Hi</npc>'), '<npc id="user"><npc id="ada">Hi</npc></npc>');
    assert.equal(wrapUserMessage('<npc id="user">Hi</npc> and more'), '<npc id="user"><npc id="user">Hi</npc> and more</npc>');
});
