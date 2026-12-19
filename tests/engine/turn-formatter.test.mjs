import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DEFAULT_SPEAKER_RULE } from '../../src/constants.js';
import { formatTurnsAfterMarkdown, formatTurnsBeforeMarkdown } from '../../src/speakers/turnFormatter.js';

const roundTrip = (mes) => formatTurnsAfterMarkdown(formatTurnsBeforeMarkdown(mes));

test('DEFAULT_SPEAKER_RULE instructs the LLM to write inner thoughts in backticks', () => {
    assert.match(DEFAULT_SPEAKER_RULE, /inner thoughts/i);
    assert.match(DEFAULT_SPEAKER_RULE, /`like this`/);
    assert.match(DEFAULT_SPEAKER_RULE, /<character_card id="ada">[^<]*`[^`]+`[^<]*"[^"]+"<\/character_card>/);
});

test('inline backticks inside <character_card> blocks become <span data-npcb-thought> elements', () => {
    const input = 'The fire crackles.\n<character_card id="ada">Ada sets down the kettle. `He looks exhausted.` "You should rest."</character_card>';
    const before = formatTurnsBeforeMarkdown(input);
    assert.ok(!before.includes('`'), 'backticks inside <character_card> are replaced before Markdown runs');
    const html = formatTurnsAfterMarkdown(`<p>The fire crackles.</p>${before}`);
    assert.ok(html.includes('<div data-npcb-turn="ada"><div data-npcb-ava></div><div data-npcb-body>'));
    assert.ok(html.includes('<span data-npcb-thought>He looks exhausted.</span>'));
    assert.ok(html.includes('"You should rest."'));
});

test('backticks outside <character_card> blocks are left untouched', () => {
    const input = 'Use `code` here.\n<character_card id="ada">Ada sighs. `Not again.`</character_card>\nAnd `more code`.';
    const out = roundTrip(input);
    assert.ok(out.includes('Use `code` here.'));
    assert.ok(out.includes('<span data-npcb-thought>Not again.</span>'));
    assert.ok(out.includes('And `more code`.'));
});

test('streaming unclosed <character_card> block still formats completed thoughts without breaking partial ones', () => {
    const streaming = '<character_card id="ada">Ada pauses. `Wait a second.` `Still typ';
    const out = roundTrip(streaming);
    assert.ok(out.includes('<span data-npcb-thought>Wait a second.</span>'));
    assert.ok(out.includes('`Still typ'));
});

test('fenced code blocks and double backticks inside <character_card> are not turned into thoughts', () => {
    const input = '<character_card id="ada">```js\nconst a = `x`;\n```\n``literal``\n`actual thought`</character_card>';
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

test('speakerParts: narration and speaker blocks in order, tracker block left out, empty parts dropped', async () => {
    const { speakerParts } = await import('../../src/speakers/turnFormatter.js');
    const mes = 'The door creaks.\n\n<character_card id="mira">"Who goes there?"</character_card>\n\nWind howls.<character_card id=\'bob\' mood="x">*grunts*</character_card><character_card id="mira">Answer!</character_card>\n<npcs>[{"id":"mira"}]</npcs>';
    assert.deepEqual(speakerParts(mes), [
        { speaker: null, text: 'The door creaks.' },
        { speaker: 'mira', text: '"Who goes there?"' },
        { speaker: null, text: 'Wind howls.' },
        { speaker: 'bob', text: '*grunts*' },
        { speaker: 'mira', text: 'Answer!' },
    ]);
    assert.deepEqual(speakerParts('<character_card id="a">Hi <character_card id="b">Yo'), [{ speaker: 'a', text: 'Hi' }, { speaker: 'b', text: 'Yo' }], 'an unclosed block ends at the next one');
    assert.deepEqual(speakerParts('Just narration.'), [{ speaker: null, text: 'Just narration.' }]);
    assert.deepEqual(speakerParts(''), []);
    assert.deepEqual(speakerParts('Text <npcs>[{"id":'), [{ speaker: null, text: 'Text' }], 'a cut-off tracker block is left out too');
});

test('speaker blocks use <character_card id>; the old <npc> tag is not a speaker block', async () => {
    const { speakerParts } = await import('../../src/speakers/turnFormatter.js');
    assert.deepEqual(speakerParts('<character_card id="ada">Hi</character_card>'), [{ speaker: 'ada', text: 'Hi' }]);
    assert.ok(!formatTurnsBeforeMarkdown('<npc id="ada">Hi</npc>').includes('XNPCBO'));
});

test('a half-streamed speaker tag at the very end is dropped; other tags are kept', () => {
    for (const tail of ['<c', '<charac', '<character_card', '<character_card id="a', '</character_ca']) {
        assert.equal(formatTurnsBeforeMarkdown(`Rain.${tail}`), 'Rain.', tail);
    }
    for (const tail of ['<b', '<characters', '<char id="a']) {
        assert.equal(formatTurnsBeforeMarkdown(`Rain.${tail}`), `Rain.${tail}`, tail);
    }
});
