import test from 'node:test';
import assert from 'node:assert/strict';
import { SLOTS } from '../../src/logic/slots.js';
import { buildStImportPrompt, extractStCardText, parseStImportJson, parseStImportResult, rawStCardToDraft } from '../../src/logic/stCardImport.js';

test('extractStCardText reads both V1 top-level and V2 data fields', () => {
    const v1 = extractStCardText({ name: 'Mary Sue', description: 'Age: 43', personality: 'Blunt', avatar: 'Mary Sue.png' });
    assert.deepEqual(v1, { name: 'Mary Sue', description: 'Age: 43', personality: 'Blunt', scenario: '', mesExample: '', avatar: 'Mary Sue.png' });

    const v2 = extractStCardText({ avatar: 'ada.png', data: { name: 'Ada', description: 'Herbalist', personality: 'Calm', mes_example: '"Hello."' } });
    assert.equal(v2.name, 'Ada');
    assert.equal(v2.description, 'Herbalist');
    assert.equal(v2.mesExample, '"Hello."');
});

test('buildStImportPrompt fills slots, trait keys, non-prose/inference rules, and supports custom templates', () => {
    const card = {
        name: 'Mary Sue',
        description: 'Mary Sue\nage: 43\nPersonality: Sharp-tongued and loyal\nClothing: Wears skirts and blouses',
    };
    const { prompt } = buildStImportPrompt(card, { traitKeys: ['race', 'age', 'gender', 'role', 'occupation'] });
    for (const s of SLOTS) assert.ok(prompt.includes(s.key), `prompt lists slot ${s.key}`);
    assert.ok(prompt.includes('occupation'), 'prompt includes custom/extension identity keys');
    assert.match(prompt, /Do NOT summarize or rewrite into flowery prose/i);
    assert.match(prompt, /EXTRACT AND INFER actively/i);
    assert.ok(prompt.includes('Mary Sue'));

    const custom = buildStImportPrompt(card, { promptTemplate: 'Custom instruction using [[SLOTS]]' });
    assert.ok(custom.prompt.startsWith('Custom instruction using head (Head)'));
    assert.ok(custom.prompt.includes('Mary Sue'), 'card is appended automatically when [[CARD]] is omitted');
    assert.ok(custom.prompt.includes('"outfit"'), 'JSON shape is appended automatically when [[JSON_SHAPE]] is omitted');
});

test('parseStImportResult maps Mary Sue fields, strips moved info from details, and normalizes outfit slots', () => {
    const card = { name: 'Mary Sue', description: 'Mary Sue\nage: 43\nPersonality: blablabla\nClothing: Wears skirts and blouses' };
    const llmReply = `<think>Sorting fields into JSON.</think>
\`\`\`json
{
  "name": "Mary Sue",
  "description": "A sharp-tongued woman in her forties.",
  "traits": { "race": "human", "age": "43", "gender": "female", "role": "merchant" },
  "height": "168 cm",
  "pronouns": "",
  "sexuality": "",
  "sexual_experience": "",
  "outfit": [
    { "name": "White blouse", "slots": ["upper_outer"] },
    { "name": "Pleated skirt", "slots": ["lower_outer"] }
  ],
  "dialogue": [
    { "kind": "always", "value": "", "text": "Don't waste my time." }
  ],
  "details": "blablabla"
}
\`\`\``;
    const draft = parseStImportResult(llmReply, card, { traitKeys: ['race', 'age', 'gender', 'role'] });
    assert.equal(draft.name, 'Mary Sue');
    assert.equal(draft.traits.age, '43');
    assert.equal(draft.traits.gender, 'female');
    assert.equal(draft.pronouns, 'she/her', 'pronouns fall back to gender when blank');
    assert.equal(draft.details, 'blablabla');
    assert.deepEqual(draft.outfit.map(i => ({ name: i.name, slots: i.slots })), [
        { name: 'White blouse', slots: ['upper_outer'] },
        { name: 'Pleated skirt', slots: ['lower_outer'] },
    ]);
    assert.deepEqual(draft.dialogue, [{ kind: 'always', value: '', text: "Don't waste my time." }]);
});

test('parseStImportResult normalizes slot aliases and multi-slot garments', () => {
    const llmReply = JSON.stringify({
        name: 'Elena',
        traits: { age: 29 },
        outfit: [
            { name: 'Emerald wool dress', slots: ['upper_outer', 'lower_outer'] },
            { name: 'Leather boots', slots: ['footwear'] },
            { name: 'Silver earrings', slots: ['earrings'] },
        ],
        details: 'Quiet and observant.',
    });
    const draft = parseStImportResult(llmReply, { name: 'Elena' });
    assert.equal(draft.traits.age, '29');
    assert.deepEqual(draft.outfit.map(i => i.slots), [
        ['upper_outer', 'lower_outer'],
        ['feet_outer'],
        ['piercings'],
    ]);
});

test('rawStCardToDraft provides non-LLM fallback combining description and personality', () => {
    const draft = rawStCardToDraft({ name: 'Bram', description: 'Tall smith.', personality: 'Stoic.' });
    assert.equal(draft.name, 'Bram');
    assert.equal(draft.details, 'Tall smith.\n\nStoic.');
    assert.deepEqual(draft.outfit, []);
});

test('parseStImportJson handles broken LLM JSON without relying on strict JSON.parse', () => {
    // Missing closing quote on key, unquoted value, missing closing brace
    assert.deepEqual(parseStImportJson('{"something: something'), { something: 'something' });
    // Trailing comma inside and after closing brace
    assert.deepEqual(parseStImportJson('{"something":"something",},'), { something: 'something' });
    // Unescaped W++ quotes inside details, single quotes, invalid escapes, comments, missing & double commas, truncated end
    const messy = `Here is the converted card:
\`\`\`json
{
  "name": 'Seraphina', // forest guardian
  "traits: {
    "race": "fairy"
    "gender": "female",,
    "role": Guardian of Eldoria
  },
  "details": "[Personality= "caring", "protective", "kind"]\nShe\\'s gentle and says "Welcome."",
  "outfit": [
    {"name": "Black sundress", "slots": ["upper_outer", "lower_outer",],},
  ],
\`\`\`
Hope that helps!`;
    const parsed = parseStImportJson(messy);
    assert.equal(parsed.name, 'Seraphina');
    assert.equal(parsed.traits.race, 'fairy');
    assert.equal(parsed.traits.gender, 'female');
    assert.equal(parsed.traits.role, 'Guardian of Eldoria');
    assert.match(parsed.details, /"caring", "protective", "kind"/);
    assert.match(parsed.details, /She's gentle and says "Welcome."/);
    assert.equal(parsed.outfit.length, 1);
    assert.equal(parsed.outfit[0].name, 'Black sundress');
    assert.deepEqual(parsed.outfit[0].slots, ['upper_outer', 'lower_outer']);
});

