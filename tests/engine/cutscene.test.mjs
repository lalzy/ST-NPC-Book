// Cutscenes (API 24): narrated by the story LLM, on top of everything, gone when closed, nothing in the chat.
// node --test tests/cutscene.test.mjs (a small stand-in for the page: no browser needed)
import test from 'node:test';
import assert from 'node:assert/strict';

function fakePage() {
    const keys = new Set();
    const body = { kids: [], append(el) { this.kids.push(el); el.parent = this; } };
    const node = (cls) => ({ cls, innerHTML: '', handlers: {}, addEventListener(t, f) { this.handlers[t] = f; } });
    globalThis.document = {
        body,
        createElement() {
            const parts = { '.npcb-cs-close': node('close'), '.npcb-cs-text': node('text') };
            return { className: '', attrs: {}, innerHTML: '', setAttribute(k, v) { this.attrs[k] = v; }, querySelector: (q) => parts[q],
                remove() { body.kids = body.kids.filter(x => x !== this); } };
        },
        addEventListener: (t, f) => keys.add(f),
        removeEventListener: (t, f) => keys.delete(f),
    };
    return { body, keys };
}

test('playCutscene: the LLM narrates the prompt; the overlay stays until closed, then it resolves with the text; nothing in the chat; one at a time', async () => {
    const { body, keys } = fakePage();
    const asked = [];
    const chat = [];
    globalThis.SillyTavern = { getContext: () => ({ chat, generateQuietPrompt: async (o) => { asked.push(o.quietPrompt); return `Flesh tears.\n\nA lich rises (${asked.length}).`; } }) };
    const { playCutscene } = await import('../../src/ui/cutscene.js');
    let done = null;
    const p = playCutscene({ title: 'The Ritual', prompt: 'narrate it' }).then(t => { done = t; });
    const second = playCutscene({ title: 'Two', text: 'given text' });
    await new Promise(r => setTimeout(r, 5));
    assert.equal(body.kids.length, 1, 'one at a time');
    assert.match(body.kids[0].innerHTML, /The Ritual/);
    assert.match(body.kids[0].querySelector('.npcb-cs-text').innerHTML, /<p>Flesh tears\.<\/p><p>A lich rises \(1\)\.<\/p>/);
    assert.deepEqual(asked, ['narrate it']);
    assert.equal(done, null, 'still open');
    body.kids[0].querySelector('.npcb-cs-close').handlers.click();
    await p;
    assert.equal(done, 'Flesh tears.\n\nA lich rises (1).');
    await new Promise(r => setTimeout(r, 5));
    assert.equal(body.kids.length, 1, 'the second comes after');
    assert.match(body.kids[0].querySelector('.npcb-cs-text').innerHTML, /given text/);
    assert.equal(asked.length, 1, 'text given: nothing narrated');
    [...keys][0]({ key: 'Escape', stopPropagation() {} });
    assert.equal(await second, 'given text');
    assert.equal(body.kids.length, 0);
    assert.equal(chat.length, 0, 'nothing written to the chat');
});
