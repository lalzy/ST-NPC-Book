import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DEFAULT_SPEAKER_RULE } from '../../src/constants.js';
import { formatTurnsAfterMarkdown, formatTurnsBeforeMarkdown } from '../../src/speakers/turnFormatter.js';

const roundTrip = (mes) => formatTurnsAfterMarkdown(formatTurnsBeforeMarkdown(mes));

test('DEFAULT_SPEAKER_RULE instructs the LLM to write inner thoughts in backticks', () => {
    assert.match(DEFAULT_SPEAKER_RULE, /inner thoughts/i);
    assert.match(DEFAULT_SPEAKER_RULE, /`like this`/);
    assert.match(DEFAULT_SPEAKER_RULE, /<npc id="ada">[^<]*`[^`]+`[^<]*"[^"]+"<\/npc>/);
});

test('inline backticks inside <npc> blocks become <span data-npcb-thought> elements', () => {
    const input = 'The fire crackles.\n<npc id="ada">Ada sets down the kettle. `He looks exhausted.` "You should rest."</npc>';
    const before = formatTurnsBeforeMarkdown(input);
    assert.ok(!before.includes('`'), 'backticks inside <npc> are replaced before Markdown runs');
    const html = formatTurnsAfterMarkdown(`<p>The fire crackles.</p>${before}`);
    assert.ok(html.includes('<div data-npcb-turn="ada"><div data-npcb-ava></div><div data-npcb-body>'));
    assert.ok(html.includes('<span data-npcb-thought>He looks exhausted.</span>'));
    assert.ok(html.includes('"You should rest."'));
});

test('backticks outside <npc> blocks are left untouched', () => {
    const input = 'Use `code` here.\n<npc id="ada">Ada sighs. `Not again.`</npc>\nAnd `more code`.';
    const out = roundTrip(input);
    assert.ok(out.includes('Use `code` here.'));
    assert.ok(out.includes('<span data-npcb-thought>Not again.</span>'));
    assert.ok(out.includes('And `more code`.'));
});

test('streaming unclosed <npc> block still formats completed thoughts without breaking partial ones', () => {
    const streaming = '<npc id="ada">Ada pauses. `Wait a second.` `Still typ';
    const out = roundTrip(streaming);
    assert.ok(out.includes('<span data-npcb-thought>Wait a second.</span>'));
    assert.ok(out.includes('`Still typ'));
});

test('fenced code blocks and double backticks inside <npc> are not turned into thoughts', () => {
    const input = '<npc id="ada">```js\nconst a = `x`;\n```\n``literal``\n`actual thought`</npc>';
    const out = roundTrip(input);
    assert.ok(out.includes('```js\nconst a = `x`;\n```'));
    assert.ok(out.includes('``literal``'));
    assert.ok(out.includes('<span data-npcb-thought>actual thought</span>'));
});

test('style.css italicizes inner thoughts and applies the speaker dialogue color', () => {
    const css = readFileSync(new URL('../../style.css', import.meta.url), 'utf8');
    assert.match(css, /\[data-npcb-thought\][\s\S]*font-style:\s*italic/);
    assert.match(css, /div\[data-npcb-turn\]\.npcb-colored\s+\[data-npcb-thought\][\s\S]*color:\s*var\(--npcb-c\)\s*!important/);
});
