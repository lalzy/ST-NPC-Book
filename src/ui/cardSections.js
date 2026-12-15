// A card's sections (Identity, Profile, sister extensions' sections) and root fields, drawn the same way for an NPC
// Library card (the template editor) and for a chat's instance card (its own copy of the card): the instance card
// mirrors the template's format. `cls` is the class prefix of the card's own inputs ('npcb-ed' / 'npcb-ic');
// sister extensions' fields (API 12 / 13) always use npcb-ed-xfield, read back with readFieldInputs.

import { arrangeFields, customFields, customSections, fieldInputHtml, fieldValue } from '../core/fields.js';
import { lockedTraits } from '../core/lockedTraits.js';
import { esc } from '../core/utils.js';
import { defaultPronouns } from '../logic/profile.js';
import { traitInputHtml } from './traitInput.js';
import { traitValue } from '../logic/traitValue.js';

/** Items of one place ('root', 'identity', 'profile' or a section id) with that place's extension fields arranged in. */
export function withFieldsHtml(items, place, card, ext = card?.ext) {
    return arrangeFields(items, customFields(place), f => ({ key: f.prompt, html: fieldInputHtml(f, fieldValue(card, f, ext)) }))
        .map(x => x.html).join('');
}

/**
 * Identity, Profile, then the sister extensions' sections at their before/after anchors, each with its fields.
 * @param {{ card: object, ext?: object, traitKeys: string[], locked?: object, cls: string }} p
 */
export function cardSectionsHtml({ card, ext = card?.ext, traitKeys, locked = {}, cls }) {
    const t = card || {};
    const pron = String(t.pronouns ?? '').trim();
    const identityHtml = withFieldsHtml(traitKeys.map(k => ({ key: k, html: traitInputHtml(`${cls}-trait`, k, t.traits?.[k], locked) })), 'identity', t, ext);
    const profileHtml = withFieldsHtml([
        { key: 'height', html: `<label>Height<input class="text_pole ${cls}-height" value="${esc(t.height ?? '')}" placeholder="e.g. 170 cm, tall"></label>` },
        { key: 'pronouns', html: `<label>Pronouns<input class="text_pole ${cls}-pronouns" value="${esc(pron || defaultPronouns(t.traits?.gender))}" data-auto="${pron ? '0' : '1'}" placeholder="he/him, she/her, they/them"></label>` },
        { key: 'sexuality', html: `<label>Sexuality<input class="text_pole ${cls}-sexuality" value="${esc(t.sexuality ?? '')}" placeholder="e.g. heterosexual, bisexual, gay, asexual"></label>` },
        { key: 'sexualExperience', html: `<label>Sexual experience<input class="text_pole ${cls}-sexexp" value="${esc(t.sexualExperience ?? '')}" placeholder="e.g. virgin, experienced"></label>` },
    ], 'profile', t, ext);
    return arrangeFields([
        { key: 'identity', html: `<div class="npcb-ed-traits">
        <div><b>Identity</b> <small class="npcb-dim">(used to tell same-name characters apart; empty fields fall back to searching the Details text)</small></div>
        ${identityHtml}
      </div>` },
        { key: 'profile', html: `<div class="npcb-ed-traits npcb-ed-profile">
        <div><b>Profile</b> <small class="npcb-dim">(sent to the LLM; not used for matching)</small></div>
        ${profileHtml}
      </div>` },
    ], customSections(), sec => ({ key: sec.id, html: `<div class="npcb-ed-traits npcb-ed-section" data-section="${esc(sec.id)}">
        <div><b>${esc(sec.label)}</b>${sec.hint ? ` <small class="npcb-dim">(${esc(sec.hint)})</small>` : ''}</div>
        ${withFieldsHtml([], sec.id, t, ext)}
      </div>` })).map(x => x.html).join('\n      ');
}

/**
 * Identity traits and Profile values as the card's inputs hold them now. `find(selector)` returns the inputs (jQuery),
 * `scope` 'template' or 'instance' (for traits an extension locks).
 */
export function readSectionInputs(find, cls, card, scope, ext = card?.ext) {
    const traits = {};
    find(`.${cls}-trait`).each((_, el) => { traits[$(el).data('key')] = traitValue($(el).data('key'), $(el).val()); });
    Object.assign(traits, lockedTraits({ ...card, traits }, scope, ext));
    const val = (sel) => String(find(`.${cls}-${sel}`).val() ?? '').trim();
    return { traits, height: val('height'), pronouns: val('pronouns'), sexuality: val('sexuality'), sexualExperience: val('sexexp') };
}

/** Pronouns follow the gender until edited by hand (template and instance card alike). */
export function bindPronounAuto(root, cls, ns = '') {
    root.on(`input${ns}`, `.${cls}-pronouns`, (e) => { e.target.dataset.auto = '0'; });
    root.on(`input${ns}`, `.${cls}-trait[data-key="gender"]`, (e) => {
        const p = root.find(`.${cls}-pronouns`);
        if (p.attr('data-auto') !== '0') p.val(defaultPronouns(e.target.value));
    });
}

/** Update every derived field's read-only box under `root` from `card` (the card as its inputs hold it now). */
export function refreshDerived(root, card) {
    const boxes = root.find('.npcb-ed-derived');
    if (!boxes.length) return;
    const fields = customFields();
    boxes.each((_, el) => {
        const f = fields.find(x => x.extId === el.dataset.ext && x.key === el.dataset.key);
        if (f) $(el).val(String(fieldValue(card, f) ?? ''));
    });
}
