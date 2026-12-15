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

test('imageUploadBody: a data URL as SillyTavern\'s image upload takes it, in the given folder (API 29)', async () => {
    const { imageUploadBody } = await import('../../src/images/imageTools.js');
    assert.deepEqual(imageUploadBody('data:image/jpeg;base64,QUJD', 'Valoria Map', 'npc-book-travel', 5),
        { image: 'QUJD', format: 'jpg', ch_name: 'npc-book-travel', filename: 'valoria_map_5' });
    assert.equal(imageUploadBody('data:image/png;base64,QQ==', 'x').ch_name, 'npc-book');
    assert.throws(() => imageUploadBody('https://x/y.png', 'x'));
});

test('util.nameSimilarity (API 31): the name matching sister extensions share', async () => {
    const { nameSimilarity } = await import('../../src/logic/matching.js');
    assert.equal(nameSimilarity('The Amazing Hydra', 'the amazing hydra'), 1);
    assert.ok(nameSimilarity('Hydra Hunt', 'The Hydra Hunt') >= 0.7);
    assert.ok(nameSimilarity('Goblin Trouble', 'Wolves at the Door') < 0.5);
    assert.equal(nameSimilarity('', 'x'), 0);
});

test('fileUploadBody / blobToBase64: a file as SillyTavern\'s file upload takes it, named so it accepts it (API 36)', async () => {
    const { fileUploadBody, blobToBase64 } = await import('../../src/files/serverFiles.js');
    assert.deepEqual(fileUploadBody('QUJD', 'Mira: chat 3/#12', '.WAV', 7), { name: 'mira_chat_3_12_7.wav', data: 'QUJD' });
    assert.match(fileUploadBody('x', 'ÅÆØ tale', 'wav', 1).name, /^[a-zA-Z0-9_\-.]+$/, 'only characters SillyTavern accepts');
    assert.throws(() => fileUploadBody('x', 'a', ''), /extension/);
    assert.equal(await blobToBase64(new Blob([new Uint8Array([65, 66, 67])])), 'QUJD');
    const big = new Uint8Array(100000).map((_, i) => i % 256);
    assert.equal(await blobToBase64(new Blob([big])), Buffer.from(big).toString('base64'), 'large files in pieces');
});
