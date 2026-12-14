import test from 'node:test';
import assert from 'node:assert/strict';
import { candidateGalleryFolders, galleryFileLabel, galleryImageUrl, normalizeFolderList, normalizeFolderPath } from '../../src/logic/gallery.js';

test('normalizeFolderPath and normalizeFolderList handle arrays, objects, backslashes, duplicates', () => {
    assert.equal(normalizeFolderPath('/Fantasy\\Eldoria/'), 'Fantasy/Eldoria');
    assert.deepEqual(
        normalizeFolderList(['/Seraphina/', 'npc-book', 'Seraphina', { name: 'My Story\\Act 1' }, '']),
        ['My Story/Act 1', 'npc-book', 'Seraphina'],
    );
    assert.deepEqual(normalizeFolderList({ folders: ['B', 'a'] }), ['a', 'B']);
    assert.deepEqual(normalizeFolderList(null), []);
});

test('galleryImageUrl encodes segments without breaking nested slashes or already-prefixed paths', () => {
    assert.equal(galleryImageUrl('My Story/Act 1', 'scene 01.png'), '/user/images/My%20Story/Act%201/scene%2001.png');
    assert.equal(galleryImageUrl('', 'loose pic.webp'), '/user/images/loose%20pic.webp');
    assert.equal(galleryImageUrl('Seraphina', 'user/images/Seraphina/glade 2.png'), '/user/images/Seraphina/glade%202.png');
    assert.equal(galleryImageUrl('Seraphina', '/user/images/Seraphina/glade.png'), '/user/images/Seraphina/glade.png');
    assert.equal(galleryFileLabel('user/images/Seraphina/glade 2.png'), 'glade 2.png');
});

test('candidateGalleryFolders puts current character and npc-book first and deduplicates', () => {
    const chars = [{ name: 'Alice' }, { name: 'Seraphina' }, { name: 'Alice' }];
    assert.deepEqual(candidateGalleryFolders(chars, 1), ['Seraphina', 'npc-book', 'Alice']);
});
