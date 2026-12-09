// Every extension of the NPC Book set shows NPC Book's icon on its Extensions drawer, so users can tell the set apart.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

test('the TTRPG Rules drawer header carries NPC Book\'s icon', () => {
    const src = readFileSync(new URL('../../src/ui/ttrpgRules.js', import.meta.url), 'utf8');
    const headers = [...src.matchAll(/inline-drawer-header">\s*<b><i class="([^"]+)"/g)].map(m => m[1]);
    assert.ok(headers.length >= 1, 'a top drawer header');
    for (const cls of headers) assert.equal(cls, 'fa-solid fa-users-viewfinder');
});
