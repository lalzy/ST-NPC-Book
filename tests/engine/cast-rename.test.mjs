// Greeting starting cast (src/logic/castList.js) and reply rewriting (src/logic/rename.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { castEntries, extractCharacterList, applyClothingOverride, applyCastOverrides } from '../../src/logic/castList.js';
import { remapSpeakerIds, renameInText, nameMentioned, sanitizeSpeakerTags } from '../../src/logic/rename.js';

test('castEntries: [{ref, overrides}]; every entry needs a string id', () => {
    assert.deepEqual(castEntries([{ id: ' suzie ', posture: 'sitting' }, { id: 'tom' }]), [{ ref: 'suzie', overrides: { posture: 'sitting' } }, { ref: 'tom', overrides: {} }]);
    assert.throws(() => castEntries({}), /must be an array/);
    assert.throws(() => castEntries([{ id: 'a' }, { name: 'b' }]), /entry 2 needs an "id"/);
    assert.throws(() => castEntries([{ id: '  ' }]), /entry 1/);
});

test('extractCharacterList: only the "characters" list is taken; other keys stay; errors leave the greeting as it is', () => {
    const g = 'Hello.\n```json\n{\n  "characters": [{"id": "suzie", "posture": "sitting"}],\n  "phone": {"x": 1}\n}\n```';
    const r = extractCharacterList(g);
    assert.equal(r.found, true);
    assert.deepEqual(r.entries, [{ ref: 'suzie', overrides: { posture: 'sitting' } }]);
    assert.match(r.cleaned, /"phone"/);
    assert.doesNotMatch(r.cleaned, /characters/);
    assert.deepEqual(extractCharacterList('{"characters": "someone else\'s"}'), { found: false, entries: [], cleaned: '{"characters": "someone else\'s"}', error: null });
    const bad = extractCharacterList('{"characters": [{"name": "x"}]}');
    assert.equal(bad.found, true);
    assert.match(bad.error, /needs an "id"/);
    assert.equal(bad.cleaned, '{"characters": [{"name": "x"}]}');
    assert.equal(extractCharacterList('{"characters": [{"id": "a"}').error, 'unclosed [ in "characters"');
    assert.equal(extractCharacterList('No block.').found, false);
});

test('applyClothingOverride: loose matching into the catalog; strict refusals become warnings', () => {
    const catalog = [{ id: 'blue_jeans', name: 'Blue Jeans', slots: ['lower_outer'] }];
    let r = applyClothingOverride([], 'jeans', { catalog });
    assert.equal(r.outfit[0].id, 'blue_jeans');
    assert.deepEqual(r.added, []);
    r = applyClothingOverride([], ['jeans', 'tiara'], { catalog, strict: true });
    assert.deepEqual(r.warnings, ['"tiara" is not allowed (not in the wardrobe)']);
    r = applyClothingOverride([], 'tiara', {});
    assert.equal(r.added[0].name, 'tiara');
});

test('applyCastOverrides: posture / state through the lists (text kept when no match), feelings, clothing, slot keys, unknown fields', () => {
    const inst = { id: 'suzie', posture: 'Standing', state: 'Calm', outfit: [{ id: 'a', name: 'Apron', slots: ['upper_outer'] }] };
    const r = applyCastOverrides(inst, { pose: 'sits on a barstool', mood: 'xyzzy plugh', thoughts: ' hm ', 'bottom-outer': 'skirt', wear: 'boots', tail: 'fluffy' },
        { postures: ['Standing', 'Sitting'], states: ['Calm', 'Angry'] });
    assert.equal(r.instance.posture, 'Sitting');
    assert.equal(r.instance.state, 'xyzzy plugh', 'no close state: the text as written');
    assert.equal(r.instance.feelings, 'hm');
    assert.deepEqual(r.instance.outfit.map(w => w.name).sort(), ['Apron', 'boots', 'skirt']);
    assert.deepEqual(r.added.map(x => x.name).sort(), ['boots', 'skirt']);
    assert.deepEqual(r.warnings, ['unknown field "tail"']);
    assert.equal(inst.outfit.length, 1, 'the instance passed in is not changed');
});

test('applyCastOverrides: details overwrite by default, or append / prepend via mode object', () => {
    const inst = { id: 'suzie', details: 'Blunt tavern keeper.' };
    // Plain string overwrites
    assert.equal(applyCastOverrides(inst, { details: 'Brand new profile.' }).instance.details, 'Brand new profile.');
    // mode: "append" adds to the end without overwriting
    assert.equal(
        applyCastOverrides(inst, { details: { mode: 'append', text: 'Tonight she hides a dagger.' } }).instance.details,
        'Blunt tavern keeper.\n\nTonight she hides a dagger.',
    );
    // Alternate text keys and shorthand
    assert.equal(
        applyCastOverrides(inst, { details: { mode: 'append', value: 'Extra note.', separator: ' ' } }).instance.details,
        'Blunt tavern keeper. Extra note.',
    );
    assert.equal(
        applyCastOverrides(inst, { details: { append: 'Shorthand note.' } }).instance.details,
        'Blunt tavern keeper.\n\nShorthand note.',
    );
    // Empty existing details: append just sets the text without leading separator
    assert.equal(
        applyCastOverrides({ id: 'suzie', details: '' }, { details: { mode: 'append', text: 'Only this.' } }).instance.details,
        'Only this.',
    );
    // mode: "prepend" and object without mode (defaults to replace)
    assert.equal(
        applyCastOverrides(inst, { details: { mode: 'prepend', text: 'Secretly a spy.' } }).instance.details,
        'Secretly a spy.\n\nBlunt tavern keeper.',
    );
    assert.equal(
        applyCastOverrides(inst, { details: { text: 'Replaced without mode.' } }).instance.details,
        'Replaced without mode.',
    );
    // Unknown mode keeps existing details and warns
    const bad = applyCastOverrides(inst, { details: { mode: 'merge', text: 'x' } });
    assert.equal(bad.instance.details, 'Blunt tavern keeper.');
    assert.match(bad.warnings[0], /unknown mode "merge"/);
    assert.equal(inst.details, 'Blunt tavern keeper.', 'original instance is not mutated');
});

test('remapSpeakerIds: ids in <character_card> tags, any quoting, case-insensitive; other text untouched', () => {
    const t = 'aldric says <character_card id="to_be_allocated">Hi</character_card> <character_card id=Aldric>Yo</character_card> <character_card id=\'tom\'>x</character_card>';
    assert.equal(remapSpeakerIds(t, { to_be_allocated: 'gandalf', aldric: 'gandalf' }), 'aldric says <character_card id="gandalf">Hi</character_card> <character_card id="gandalf">Yo</character_card> <character_card id=\'tom\'>x</character_card>');
    assert.equal(remapSpeakerIds('x', {}), 'x');
});

test('renameInText: full name, then the first name alone, possessives follow; whole words only', () => {
    const t = 'Aldric Stormcrow nods. Aldric\'s staff glows. Aldricson laughs.';
    assert.equal(renameInText(t, 'Aldric Stormcrow', 'Gandalf the gray!'), 'Gandalf the gray nods. Gandalf\'s staff glows. Aldricson laughs.');
    assert.equal(renameInText('Bob waves.', 'Bob', 'Robert Smith'), 'Robert waves.');
    assert.equal(renameInText('Bob waves.', 'Bob', 'bob'), 'Bob waves.');
    assert.equal(renameInText('Bob waves.', '', 'X'), 'Bob waves.');
});

test('renameInText: an article is never a name; fullOnly leaves the first word of a role name alone', () => {
    assert.equal(renameInText('The door opens. The Innkeeper nods.', 'The Innkeeper', 'Bob Miller'), 'The door opens. Bob Miller nods.');
    assert.equal(renameInText('Bob nods.', 'Bob', 'The Innkeeper'), 'The Innkeeper nods.');
    assert.equal(renameInText('The Gate opens. The Gate Guard waves.', 'Gate Guard', 'Hal', { fullOnly: true }), 'The Gate opens. Hal waves.');
    assert.equal(renameInText('You see the Innkeeper. The Innkeeper nods.', 'The Innkeeper', 'Bob Miller', { fullOnly: true }), 'You see Bob Miller. Bob Miller nods.');
    assert.equal(renameInText('Guard waves.', 'Guard', 'Hal', { fullOnly: true }), 'Hal waves.');
});

test('nameMentioned: a leading article does not count as the name', () => {
    assert.equal(nameMentioned('The Innkeeper', ['I walk to the door']), false);
    assert.equal(nameMentioned('The Innkeeper', ['I wave at the innkeeper']), true);
});

test('nameMentioned: the name or its first word, whole word, any case', () => {
    assert.equal(nameMentioned('Lily Hart', ['I saw lily yesterday']), true);
    assert.equal(nameMentioned('Lily Hart', ['Lilyanne is here']), false);
    assert.equal(nameMentioned('!!', ['x']), false);
    assert.equal(nameMentioned('Bo', null), false);
});

test('sanitizeSpeakerTags: data stuffed in the tag is cut back to the id and returned as entries; empty blocks go', () => {
    const t = 'A <character_card id="x" name="Xan" new="true" posture="sitting" outfit="hat, boots" traits="old, grey">Hi</character_card>\n<character_card id="dead"></character_card> <character_card id="ok">Yo</character_card>';
    const r = sanitizeSpeakerTags(t);
    assert.equal(r.text, 'A <character_card id="x">Hi</character_card><character_card id="ok">Yo</character_card>', 'the empty block goes with the whitespace around it');
    assert.deepEqual(r.entries, [{ id: 'x', name: 'Xan', new: true, posture: 'sitting', outfit: { wear: ['hat', 'boots'] }, description: 'old, grey' }]);
    const j = sanitizeSpeakerTags('<character_card name="Yu" wardrobe=\'[{"name": "Cap"}]\'>a</character_card>');
    assert.equal(j.text, '<character_card id="Yu">a</character_card>', 'no id: the name stands in');
    assert.deepEqual(j.entries, [{ id: '', name: 'Yu', wardrobe: [{ name: 'Cap' }] }]);
    assert.deepEqual(sanitizeSpeakerTags('<character_card id="ok">x</character_card>'), { text: '<character_card id="ok">x</character_card>', entries: [] });
});
