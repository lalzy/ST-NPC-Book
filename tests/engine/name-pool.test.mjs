import test from 'node:test';
import assert from 'node:assert/strict';
import { genderBucket, isTempName, parseNameLines, parseNamesCsv, pickRandomName } from '../../src/logic/namePool.js';
import { renameInText } from '../../src/logic/rename.js';
import { applyTracker, findLookups } from '../../src/logic/trackerApply.js';

test('parseNamesCsv and parseNameLines extract and deduplicate names cleanly', () => {
    const csv = [
        'rank,name,spelling_variants,total_count,cumulative_pct,year_min,year_max,year_peak,biblical,is_palindrome,pronunciations,first_letter,stresses,syllables,alliteration,alliteration_first,unisex_pct,unisex_dominant,nickname_of,nicknames',
        '1,John,Jon Jonn Johnn,5346458,2.8,1880,2024,1947,Person,,JH AA1 N,J,1,1,,,0.4,M,,Jack Johnny',
        '2,James,Jaymes,5241662,5.6,1880,2024,1947,Person,,JH EY1 M IY0 Z | JH EY1 M Z,J,10 | 1,2,,,0.5,M,,Jim Jimmy Jay',
    ].join('\n');
    const names = parseNamesCsv(csv);
    assert.deepEqual(names, ['John', 'Jon', 'Jonn', 'Johnn', 'Jack', 'Johnny', 'James', 'Jaymes', 'Jim', 'Jimmy', 'Jay']);
    assert.deepEqual(parseNamesCsv('Alice\nBeth\nalice'), ['Alice', 'Beth']);
    assert.deepEqual(parseNameLines('Mary Ann\nClara, clARA; Beth\n  \n123'), ['Mary Ann', 'Clara', 'Beth']);
});

test('pickRandomName strictly respects gender/pronouns and avoids usedNames', () => {
    const boyNames = ['John', 'James'];
    const girlNames = ['Sarah', 'Clara'];
    assert.equal(genderBucket('female'), 'female');
    assert.equal(genderBucket('male'), 'male');
    assert.equal(genderBucket('', 'she/her'), 'female');
    assert.equal(genderBucket('', 'he/him'), 'male');
    assert.equal(genderBucket('non-binary'), 'any');

    assert.equal(pickRandomName({ gender: 'female', boyNames, girlNames, usedNames: ['Sarah'], rng: () => 0 }), 'Clara');
    assert.equal(pickRandomName({ gender: 'male', boyNames, girlNames, usedNames: ['John'], rng: () => 0 }), 'James');
    // Never cross-assign gender when the matching pool is empty
    assert.equal(pickRandomName({ gender: 'female', boyNames, girlNames: [] }), '');
    assert.equal(pickRandomName({ gender: 'male', boyNames: [], girlNames }), '');
});

test('applyTracker uses pickName for new NPCs, rewrites temp names, and never renames existing NPCs', () => {
    const existing = { id: 'ada', name: 'Ada', traits: { gender: 'female' }, posture: 'Standing', state: 'Calm', outfit: [] };
    const prev = { instances: { ada: existing }, active: ['ada'] };
    const entries = [
        { id: 'ada', posture: 'Sitting' },
        { id: 'to_be_allocated', name: 'to_be_allocated', new: true, traits: { gender: 'female', role: 'herbalist' }, description: 'to_be_allocated is a herbalist.', details: 'To_be_allocated carries herbs.', feelings: 'to_be_allocated wonders who is there.' },
    ];
    const r = applyTracker(entries, prev, {
        library: { ada: existing },
        threshold: 0.5,
        numericTolerance: 2,
        postures: ['Standing', 'Sitting'],
        states: ['Calm'],
        traitKeys: ['gender', 'role'],
        pickName: (entry, { traits, profile }) => pickRandomName({ gender: traits.gender, pronouns: profile.pronouns, boyNames: ['John'], girlNames: ['Clara'], rng: () => 0 }),
    });

    assert.equal(r.scene.instances.ada.name, 'Ada', 'existing NPC is never renamed');
    assert.equal(r.created.length, 1);
    assert.equal(r.created[0].name, 'Clara');
    assert.equal(r.created[0].id, 'clara');
    assert.equal(r.created[0].description, 'Clara is a herbalist.');
    assert.equal(r.created[0].details, 'Clara carries herbs.');
    assert.equal(r.scene.instances.clara.feelings, 'Clara wonders who is there.');
    assert.deepEqual(r.renames, [['to_be_allocated', 'Clara']]);
    assert.equal(renameInText("To_be_allocated smiles. to_be_allocated's cloak rustles.", 'to_be_allocated', 'Clara'), "Clara smiles. Clara's cloak rustles.");
});

test('findLookups still matches temp-named new NPCs by role and gender so the NPC picker pops up', () => {
    assert.equal(isTempName('to_be_allocated'), true);
    assert.equal(isTempName('to_be_allocated_2'), true);
    assert.equal(isTempName('NEW_NPC_1'), true);
    assert.equal(isTempName('Mara'), false);
    const prev = { instances: {}, active: [] };
    const library = {
        ada: { id: 'ada', name: 'Ada', traits: { gender: 'female', role: 'herbalist' } },
        gandalf: { id: 'gandalf', name: 'Gandalf', traits: { gender: 'male', role: 'wizard' } },
    };
    const { lookups } = findLookups(
        [{ id: 'to_be_allocated', name: 'to_be_allocated', new: true, traits: { gender: 'male', role: 'wizard' }, description: 'An old wizard.' }],
        prev,
        { library, threshold: 0.5, numericTolerance: 2 },
    );
    assert.equal(lookups.length, 1);
    assert.equal(lookups[0].candidates[0].id, 'gandalf');
});
