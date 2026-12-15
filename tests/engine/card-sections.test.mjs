// The chat instance card mirrors the template card's format: both are drawn by ui/cardSections.js, so a sister
// extension's fields and sections (API 12 / 13) show on both, each with that card's own values.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { extensions } from '../../src/core/runtime.js';
import { cardSectionsHtml, withFieldsHtml } from '../../src/ui/cardSections.js';

const PROFILE_LIKE = {
    id: 'profile',
    sections: [{ id: 'appearance', label: 'Appearance', hint: 'sent to the LLM', after: 'profile' }],
    fields: [
        { name: 'Occupation', place: 'profile', after: 'sexualExperience', key: 'occupation' },
        { name: 'Hair', place: 'appearance', key: 'hair', placeholder: 'e.g. short' },
        { name: 'Title', place: 'root', after: 'name', key: 'title' },
    ],
};

function withExt(fn) {
    extensions.clear();
    extensions.set(PROFILE_LIKE.id, PROFILE_LIKE);
    try { return fn(); } finally { extensions.clear(); }
}

const template = { id: 'ada', name: 'Ada', traits: { gender: 'female', age: '30' }, height: '170', ext: { profile: { occupation: 'smith', hair: 'black' } } };
const instance = { ...template, instanceOf: 'ada', ext: { profile: { occupation: 'smith', hair: 'silver now' } } };

test('template and instance cards draw the same sections and extension fields', () => withExt(() => {
    const ed = cardSectionsHtml({ card: template, traitKeys: ['gender', 'age'], cls: 'npcb-ed' });
    const ic = cardSectionsHtml({ card: instance, traitKeys: ['gender', 'age'], cls: 'npcb-ic' });
    for (const html of [ed, ic]) {
        assert.ok(html.includes('<b>Identity</b>'));
        assert.ok(html.includes('<b>Profile</b>'));
        assert.ok(html.includes('data-section="appearance"'));
        assert.ok(html.includes('data-ext="profile" data-key="occupation"'));
        assert.ok(html.includes('data-ext="profile" data-key="hair"'));
        assert.ok(html.includes('placeholder="e.g. short"'));
    }
    // Same format, only the card's own input classes differ.
    const own = (html, cls) => html.replace(new RegExp(`\\b${cls}-(trait|height|pronouns|sexuality|sexexp)\\b`, 'g'), 'OWN-$1');
    assert.equal(own(ed, 'npcb-ed').replace('value="black"', 'value="silver now"'), own(ic, 'npcb-ic'));
    // Each card shows its own values.
    assert.ok(ed.includes('value="black"'));
    assert.ok(ic.includes('value="silver now"'));
    assert.ok(ic.includes('class="text_pole npcb-ic-trait" data-key="gender" value="female"'));
    assert.ok(ic.includes('npcb-ic-pronouns" value="she/her" data-auto="1"'));
    // Fields keep their anchors: occupation right after sexual experience, the section after Profile.
    assert.ok(ic.indexOf('npcb-ic-sexexp') < ic.indexOf('data-key="occupation"'));
    assert.ok(ic.indexOf('<b>Profile</b>') < ic.indexOf('<b>Appearance</b>'));
}));

test('root fields are arranged among the card\'s own root items', () => withExt(() => {
    const html = withFieldsHtml([{ key: 'name', html: '<i>name</i>' }, { key: 'color', html: '<i>color</i>' }], 'root', { ext: { profile: { title: 'Sir' } } });
    assert.ok(html.indexOf('<i>name</i>') < html.indexOf('data-key="title"'));
    assert.ok(html.indexOf('data-key="title"') < html.indexOf('<i>color</i>'));
    assert.ok(html.includes('value="Sir"'));
}));

test('the library editor and the chat instance card both use the shared card sections', () => {
    const src = (p) => readFileSync(new URL(`../../src/ui/${p}`, import.meta.url), 'utf8');
    for (const p of ['library/editor.js', 'roster/instanceCard.js']) {
        const s = src(p);
        assert.ok(s.includes('cardSectionsHtml('), p);
        assert.ok(s.includes('readSectionInputs('), p);
        assert.ok(s.includes('readFieldInputs('), p);
        assert.ok(s.includes('bindPronounAuto('), p);
    }
    assert.ok(src('roster/instanceCard.js').includes('ext: now.ext'));
});
