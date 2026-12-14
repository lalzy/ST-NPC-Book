// Lenient JSON and the <npcs> tracker block (src/logic/json.js, trackerParse.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import {
    salvageObjects, parseLenientJson, quoteBareWords, stripTrailingCommas, runsToEnd, matchBracket,
    dropEmptyFenceAt, dropEmptyFences, extractJsonKey,
} from '../../src/logic/json.js';
import { extractTracker } from '../../src/logic/trackerParse.js';

test('parseLenientJson: fences, prose around it, smart quotes, trailing commas, bare words', () => {
    assert.deepEqual(parseLenientJson('```json\n[{"id": "a",}]\n```'), [{ id: 'a' }]);
    assert.deepEqual(parseLenientJson('Here: {"a": 1} done.'), { a: 1 });
    assert.deepEqual(parseLenientJson('[{“name”: “Bo”}]'), [{ name: 'Bo' }]);
    assert.deepEqual(parseLenientJson('["Melee", 11, A, true, null]'), ['Melee', 11, 'A', true, null]);
    assert.deepEqual(parseLenientJson(''), []);
    assert.throws(() => parseLenientJson('{"a": }'));
});

test('quoteBareWords / stripTrailingCommas leave strings alone', () => {
    assert.equal(quoteBareWords('[a, "b c", -1.5e3, false]'), '["a", "b c", -1.5e3, false]');
    assert.equal(quoteBareWords('{"x": "say \\"hi\\" a"}'), '{"x": "say \\"hi\\" a"}');
    assert.equal(stripTrailingCommas('[1, 2, ]'), '[1, 2 ]');
    assert.equal(stripTrailingCommas('{"a": "x,}", }'), '{"a": "x,}" }');
});

test('matchBracket / runsToEnd: closing bracket index, strings skipped; cut-off vs wrongly closed', () => {
    assert.equal(matchBracket('[1, [2], "]"]', 0), 12);
    assert.equal(matchBracket('{"a": [1, 2}', 0), -1, 'wrong bracket');
    assert.equal(matchBracket('[1, 2', 0), -1);
    assert.equal(runsToEnd('[1, {"a": 2', 0), true);
    assert.equal(runsToEnd('[1, 2]', 0), false);
    assert.equal(runsToEnd('[1, 2}', 0), false, 'closed by the wrong bracket is not cut off');
});

test('salvageObjects: intact entries kept, a broken one skipped, a cut-off tail dropped', () => {
    const r = salvageObjects('[{"id": "a"}, {"id": "b", "gender": 48, 48}, {"id": "c", "x": [1, 2]}, {"id": "d", "na');
    assert.deepEqual(r.map(o => o.id), ['a', 'c']);
    assert.equal(r.skipped, 1);
});

test('salvageObjects: an entry missing its closing } before the next entry line is repaired', () => {
    const r = salvageObjects('[\n  {"id": "a", "name": "A",\n  {"id": "b"}\n]');
    assert.deepEqual(r.map(o => o.id), ['a', 'b']);
    assert.equal(r.repaired, 1);
});

test('salvageObjects: a broken nested object is replaced by null, the entry kept', () => {
    const r = salvageObjects('[{"id": "a", "sheet": {"hp": , "x"}, "name": "A"}]');
    assert.equal(r.length, 1);
    assert.deepEqual(r[0], { id: 'a', sheet: null, name: 'A' });
    assert.equal(r.repaired, 1);
});

test('dropEmptyFenceAt / dropEmptyFences: only fences with nothing (or a language tag) inside go', () => {
    assert.equal(dropEmptyFences('Hi\n```json\n\n```\nBye'), 'Hi\n\nBye');
    assert.equal(dropEmptyFences('```\ncode\n```'), '```\ncode\n```');
    const t = 'Text\n```json\n\n```';
    assert.equal(dropEmptyFenceAt(t, t.indexOf('\n\n') + 1), 'Text\n', 'at = where the block was taken out, between the fences');
    assert.equal(dropEmptyFenceAt('A ```json\nx\n```', 9), 'A ```json\nx\n```', 'something left inside: kept');
});

test('extractJsonKey: removes only that key; the object and fence go when left empty', () => {
    const msg = 'Hi\n```json\n{\n  "characters": [{"id": "lily"}],\n  "location": "Cafe"\n}\n```';
    const r = extractJsonKey(msg, 'characters');
    assert.equal(r.found, true);
    assert.deepEqual(r.value, [{ id: 'lily' }]);
    assert.match(r.cleaned, /"location": "Cafe"/);
    assert.doesNotMatch(r.cleaned, /characters/);
    const only = extractJsonKey('Hi\n```json\n{"characters": [{"id": "a"}]}\n```', 'characters');
    assert.equal(only.cleaned.trim(), 'Hi');
    assert.equal(extractJsonKey('no json here', 'characters').found, false);
});

test('extractJsonKey: a key nested in another key is not taken; a cut-off value leaves the text unchanged', () => {
    const nested = extractJsonKey('{"scene": {"characters": [1]}}', 'characters');
    assert.equal(nested.found, false);
    const cut = 'X {"characters": [{"id": "a"';
    const r = extractJsonKey(cut, 'characters');
    assert.equal(r.cleaned, cut);
});

test('extractJsonKey: raw newlines and tabs inside string literals are escaped before parsing', () => {
    const msg = 'Hi\n```json\n{\n  "characters": [{"id": "lily", "details": {"mode": "append", "text": "Line 1.\n</inner-conflict>\n<backstory>\tLine 2.\\nLine 3."}}]\n}\n```';
    const r = extractJsonKey(msg, 'characters');
    assert.equal(r.error, null);
    assert.equal(r.value[0].details.text, 'Line 1.\n</inner-conflict>\n<backstory>\tLine 2.\nLine 3.');
});

test('extractJsonKey: forgiving parser handles key:value pairs directly inside arrays (e.g. relationships: ["user":{...}])', () => {
    const msg = `\`\`\`json
"characters":[
{"id":"lilyhusband", "in_scene":false, "temporary":{"name":"Johnny", "gender":"male", "age":"36", "height":"180cm", "relationships":["user":{"type":"neighbour"}, "lily":{"type":"spouse", "attitude":"warm"}]}},
{"id":"user", "posture":"standing"},
{"id":"lily", "posture":"standing", "relationships":[
  "user":{"type":"Neighbour", "attitude":"warm"},
   "lilysdadtemp":{"type":"spouse", "attitude":"warm"}
]}
]
\`\`\``;
    const r = extractJsonKey(msg, 'characters');
    assert.equal(r.error, null);
    assert.equal(r.value.length, 3);
    assert.deepEqual(r.value[0].temporary.relationships, [
        { user: { type: 'neighbour' } },
        { lily: { type: 'spouse', attitude: 'warm' } },
    ]);
    assert.deepEqual(r.value[2].relationships, [
        { user: { type: 'Neighbour', attitude: 'warm' } },
        { lilysdadtemp: { type: 'spouse', attitude: 'warm' } },
    ]);
});

test('extractTracker: one <npcs> block is parsed and removed; text before stays', () => {
    const r = extractTracker('She smiles.\n<npcs>[{"id": "lily", "posture": "sitting"}]</npcs>');
    assert.equal(r.found, true);
    assert.deepEqual(r.json, [{ id: 'lily', posture: 'sitting' }]);
    assert.equal(r.cleaned, 'She smiles.');
    assert.equal(r.error, null);
});

test('extractTracker: no tracker → found false, text unchanged', () => {
    const r = extractTracker('Just a story [with brackets].');
    assert.deepEqual([r.found, r.json, r.cleaned], [false, null, 'Just a story [with brackets].']);
});

test('extractTracker: a bare array with no tags; the fence around it goes too', () => {
    const r = extractTracker('Story.\n```json\n[{"id": "bob"}]\n```');
    assert.deepEqual(r.json, [{ id: 'bob' }]);
    assert.equal(r.cleaned, 'Story.');
});

test('extractTracker: several "corrected" attempts → the last that yields entries; the whole tail is removed', () => {
    const r = extractTracker('Story.\n<npcs>[{"id": "a"}]</npcs>\nWait, let me fix that:\n<npcs>[{"id": "b"}]</npcs>');
    assert.deepEqual(r.json, [{ id: 'b' }]);
    assert.equal(r.cleaned, 'Story.');
});

test('extractTracker: a wrapper object with several lists uses every list', () => {
    const r = extractTracker('<npcs>{"characters": [{"id": "a"}], "new": [{"name": "B"}]}</npcs>');
    assert.deepEqual(r.json, [{ id: 'a' }, { name: 'B' }]);
    const empty = extractTracker('<npcs>{"npcs": []}</npcs>');
    assert.deepEqual(empty.json, []);
    const single = extractTracker('<npcs>{"id": "solo", "mood": "ok"}</npcs>');
    assert.deepEqual(single.json, [{ id: 'solo', mood: 'ok' }]);
});

test('extractTracker: cut off mid-array → the intact entries, truncated: true', () => {
    const r = extractTracker('Story.\n<npcs>[{"id": "a"}, {"id": "b"}, {"id": "c", "na');
    assert.deepEqual(r.json.map(x => x.id), ['a', 'b']);
    assert.equal(r.truncated, true);
    assert.equal(r.cleaned, 'Story.');
});

test('extractTracker: tags with nothing readable → found, json null, an error', () => {
    const r = extractTracker('Story.\n<npcs>oops</npcs>');
    assert.equal(r.found, true);
    assert.equal(r.json, null);
    assert.equal(r.error, 'no readable entries');
});
