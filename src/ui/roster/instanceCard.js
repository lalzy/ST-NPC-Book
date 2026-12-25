// Popup with the card fields of one NPC instance of the open chat (its own copy of the template). Save writes to the instance only.
// It mirrors the template card's format (cardSections.js): Identity, Profile and every sister extension's fields and
// sections (API 12 / 13, drawn here since API 37), read from and saved to this instance's own data.

import { HEX_RE } from '../../constants.js';
import { ctx, hasChat } from '../../core/context.js';
import { settings } from '../../core/settings.js';
import { clone, esc } from '../../core/utils.js';
import { cloneScene } from '../../logic/instances.js';
import { currentScene, writeCurrentScene } from '../../scene/roster.js';
import { decorateAll } from '../../speakers/decorate.js';
import { lockedTraits } from '../../core/lockedTraits.js';
import { bindFieldPickers, readFieldInputs } from '../../core/fields.js';
import { avatarHtml } from '../avatar.js';
import { bindPronounAuto, cardSectionsHtml, readSectionInputs, refreshDerived, withFieldsHtml } from '../cardSections.js';
import { mountDialogueExamples } from '../library/dialogueExamples.js';
import { canPushTemplate, openTemplatePush } from './templateSync.js';

export async function openInstanceCard(id) {
    if (!hasChat()) return;
    const c = ctx();
    const inst = currentScene().instances[id];
    if (!inst) return;
    const s = settings();
    const locked = lockedTraits(inst, 'instance'); // traits a sister extension locks (API 20)
    const traitKeys = [...new Set([...s.traitKeys, ...Object.keys(inst.traits || {}), ...Object.keys(locked)])];
    const dialogue = clone(inst.dialogue || []);
    const box = $(`<div class="npcb-ext-popup npcb-inst-card">
        <div class="npcb-inst-head">${avatarHtml(inst, inst.name, 'npcb-ava-md')}<div><b>${esc(inst.name)}</b><br><small class="npcb-dim">${esc(inst.id)} · card · this chat${canPushTemplate(inst) ? ' <span class="menu_button npcb-ic-push" title="Save this card to its template in the NPC Library. Without a template, one is created."><i class="fa-solid fa-upload"></i> Save to template</span>' : ''}</small></div></div>
        <small class="npcb-dim">This chat's own copy of the card. Save changes only this chat, never the template in the NPC Library.</small>
        ${withFieldsHtml([
        { key: 'name', html: `<label>Name<input class="text_pole npcb-ic-name" value="${esc(inst.name ?? '')}"></label>` },
        { key: 'color', html: `<label>Dialogue color <small class="npcb-dim">(#RRGGBB, empty = none)</small><input class="text_pole npcb-ic-color" value="${esc(inst.color || '')}"></label>` },
    ], 'root', inst)}
        <label>Description <small class="npcb-dim">(only you see this — never sent to the LLM)</small>
            <textarea class="text_pole npcb-ic-desc" rows="3">${esc(inst.description ?? '')}</textarea></label>
        <label>Details <small class="npcb-dim">(sent to the LLM while this NPC is in the scene)</small>
            <textarea class="text_pole npcb-ic-details" rows="10">${esc(inst.details ?? '')}</textarea></label>
        <div class="npcb-dx-wrap">
            <div><b>Dialogue examples</b> <small class="npcb-dim">(sent to the LLM; mood examples only while this NPC is in that mood)</small></div>
            <div class="npcb-dx-host"></div>
        </div>
        ${cardSectionsHtml({ card: inst, traitKeys, locked, cls: 'npcb-ic' })}
    </div>`);
    mountDialogueExamples(box.find('.npcb-dx-host'), dialogue);
    // The card as its inputs hold it now (for derived and picked fields, API 13 / 35).
    const cardNow = (base) => {
        const ext = clone(base.ext || {});
        readFieldInputs(box, ext);
        return { ...base, ext, ...readSectionInputs(sel => box.find(sel), 'npcb-ic', base, 'instance', ext) };
    };
    bindPronounAuto(box, 'npcb-ic');
    bindFieldPickers(box, () => cardNow(inst));
    box.on('input change', 'input, select', () => refreshDerived(box, cardNow(inst)));
    /** The instance with what the inputs hold now, or null when they can't be saved. */
    const readCard = () => {
        let color = String(box.find('.npcb-ic-color').val() ?? '').trim();
        if (/^[0-9a-f]{6}$/i.test(color)) color = `#${color}`;
        if (color && !HEX_RE.test(color)) { toastr.warning('Dialogue color must look like #RRGGBB (or be empty). Not saved.', 'NPC Book'); return null; }
        const target = cloneScene(currentScene()).instances[id];
        if (!target) return null;
        const now = cardNow(target);
        return Object.assign(target, {
            name: String(box.find('.npcb-ic-name').val() ?? '').trim() || target.name,
            color: color.toLowerCase(),
            description: String(box.find('.npcb-ic-desc').val() ?? ''),
            details: String(box.find('.npcb-ic-details').val() ?? ''),
            dialogue: dialogue.filter(d => String(d.text ?? '').trim()).map(d => ({ kind: d.kind || 'always', value: String(d.value ?? '').trim(), text: String(d.text).trim() })),
            traits: now.traits,
            height: now.height,
            pronouns: now.pronouns,
            sexuality: now.sexuality,
            sexualExperience: now.sexualExperience,
            ext: now.ext,
        });
    };
    const storeCard = (card) => {
        const scene = cloneScene(currentScene());
        scene.instances[id] = card;
        writeCurrentScene(scene);
        decorateAll();
    };
    box.on('click', '.npcb-ic-push', () => {
        const card = readCard();
        if (card) openTemplatePush(card, () => storeCard(card));
    });
    const ok = await c.callGenericPopup(box, c.POPUP_TYPE.CONFIRM, '', { wide: true, large: true, allowVerticalScrolling: true, okButton: 'Save', cancelButton: 'Cancel' });
    if (!ok) return;
    const card = readCard();
    if (!card) return;
    storeCard(card);
    toastr.success(`Saved ${card.name}'s card for this chat.`, 'NPC Book');
}
