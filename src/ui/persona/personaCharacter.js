// Persona character window (identity, starting outfit + sister-extension sheets) and its Persona Management button.

import { getUserAvatar } from '../../../../../../personas.js';
import { ctx, hasChat } from '../../core/context.js';
import { outfitCatalog, sheetSaved } from '../../core/extHooks.js';
import { extensions } from '../../core/runtime.js';
import { save } from '../../core/settings.js';
import { clone, esc } from '../../core/utils.js';
import { resolveOutfit, startingOutfit } from '../../logic/outfit.js';
import { updateAutoInjection } from '../../prompt/injection.js';
import { currentUser, personaData, personaIdentity, personaKey } from '../../scene/persona.js';
import { identityInputsHtml, readIdentityInputs } from './identityInputs.js';
import { writeCurrentScene } from '../../scene/roster.js';
import { avatarHtml } from '../avatar.js';
import { bindTabs, tabHeadHtml } from '../tabs.js';
import { mountPaperdoll } from '../wardrobe/paperdoll.js';

/**
 * Persona character editor: identity, starting outfit and every sister-extension sheet (e.g. a stat sheet), in one window.
 * scope 'persona' (Persona Management): the persona, the blueprint new chats start from (identity and starting outfit
 * only here: a chat's user has its own copy of the identity, set on the user card and synced from the persona).
 * scope 'user' (from the open chat): this chat's copy of your sheets only. The persona is written only when you tick
 * "Also save to your persona".
 */
export async function openPersonaCharacter(tab = 'outfit', { scope = 'persona' } = {}) {
    const c = ctx();
    const p = personaData();
    p.ext = p.ext || {};
    const extTabs = [...extensions.values()].filter(x => x.personaSheet);
    const inChat = scope === 'user' && hasChat() && extTabs.length > 0;
    const u = inChat ? currentUser() : null;
    const draft = clone({ outfit: startingOutfit(p), ext: inChat ? { ...p.ext, ...(u.ext || {}) } : p.ext });
    for (const x of extTabs) if (!draft.ext[x.id]) draft.ext[x.id] = typeof x.defaultData === 'function' ? x.defaultData() : {};
    if (!(tab === 'identity' && !inChat) && (!tab.startsWith('ext:') || !extTabs.some(x => `ext:${x.id}` === tab))) tab = inChat ? `ext:${extTabs[0].id}` : 'outfit';
    const ava = personaKey() ? `<img class="npcb-ava npcb-ava-md" src="${esc(getUserAvatar(personaKey()))}">` : avatarHtml(null, c.name1, 'npcb-ava-md');
    const sub = inChat
        ? 'this chat · changes stay in this chat'
        : 'persona character · description, name and avatar come from Persona Management';
    const box = $(`<div class="npcb-persona-char">
        <div class="npcb-inst-head">${ava}<div><b>${esc(c.name1)}</b><br><small class="npcb-dim">${sub}</small></div></div>
        <div class="npcb-tabs">
            ${inChat ? '' : `<div class="npcb-tab ${tab === 'identity' ? 'active' : ''}" data-tab="identity">Identity</div>${tabHeadHtml('outfit', { label: 'Starting outfit', icon: 'fa-shirt', iconOnly: true, active: tab === 'outfit' })}`}
            ${extTabs.map(x => `<div class="npcb-tab ${tab === `ext:${x.id}` ? 'active' : ''}" data-tab="ext:${esc(x.id)}">${esc(x.personaSheet.label || x.id)}</div>`).join('')}
        </div>
        ${inChat ? '' : `<div class="npcb-tabpane" data-pane="identity" ${tab === 'identity' ? '' : 'style="display:none"'}>
            <small class="npcb-dim">Who your persona is. A new chat copies it; change it for one chat on your scene card. A chat that already started shows Sync on your scene card when this changes.</small>
            ${identityInputsHtml(personaIdentity())}
        </div>
        <div class="npcb-tabpane" data-pane="outfit" ${tab === 'outfit' ? '' : 'style="display:none"'}>
            <small class="npcb-dim">What you wear when a new chat starts (and when you switch to this persona). Click a slot to dress it.</small>
            <div class="npcb-doll-host"></div>
        </div>`}
        ${extTabs.map(x => `<div class="npcb-tabpane" data-pane="ext:${esc(x.id)}" ${tab === `ext:${x.id}` ? '' : 'style="display:none"'}><div class="npcb-ext-host" data-ext="${esc(x.id)}"></div></div>`).join('')}
        ${inChat ? '<label class="checkbox_label npcb-up"><input type="checkbox" class="npcb-up-persona"> Also save to your persona (the sheet new chats start from)</label>' : ''}
    </div>`);
    bindTabs(box);
    if (!inChat) {
        const doll = mountPaperdoll(box.find('.npcb-doll-host'), () => draft.outfit, (o) => { draft.outfit = o; }, () => {
            const cat = outfitCatalog({ source: 'editor', kind: 'user', id: 'user', subject: p, ext: draft.ext });
            return { ...cat, actions: cat.actions.map(a => ({ ...a, run: () => (a.run ? a.run({ kind: 'user', id: 'user', scope: 'persona' }) : box.find(`.npcb-tab[data-tab="ext:${a.extId}"]`).trigger('click')) })) };
        });
        box.on('click', '.npcb-tab[data-tab="outfit"]', () => doll.refresh());
    }
    const sheetScope = inChat ? 'user' : 'persona';
    for (const x of extTabs) {
        try { x.personaSheet.render(box.find(`.npcb-ext-host[data-ext="${x.id}"]`), { data: draft.ext[x.id], kind: 'user', name: c.name1, id: 'user', scope: sheetScope, subject: p }); } catch (e) { console.error(e); }
    }
    let upstream = false;
    box.on('change', '.npcb-up-persona', (e) => { upstream = e.currentTarget.checked; });
    const ok = await c.callGenericPopup(box, c.POPUP_TYPE.CONFIRM, '', { wide: true, large: true, allowVerticalScrolling: true, okButton: 'Save', cancelButton: 'Cancel' });
    if (!ok) return;
    if (inChat) {
        const now = currentUser();
        const ext = { ...(now.ext || {}) };
        for (const x of extTabs) ext[x.id] = clone(draft.ext[x.id]);
        writeCurrentScene(null, { ...now, ext });
        for (const x of extTabs) sheetSaved(x, 'personaSheet', { id: 'user', scope: 'user', data: ext[x.id] });
        if (upstream) {
            p.ext = { ...p.ext, ...clone(ext) };
            save();
            for (const x of extTabs) sheetSaved(x, 'personaSheet', { id: 'user', scope: 'persona', data: p.ext[x.id] });
        }
        updateAutoInjection();
        toastr.success(upstream ? `Saved ${c.name1}'s character in this chat and the persona.` : `Saved ${c.name1}'s character in this chat.`, 'NPC Book');
        return;
    }
    Object.assign(p, readIdentityInputs(box));
    p.outfit = draft.outfit;
    p.ext = draft.ext;
    save();
    for (const x of extTabs) sheetSaved(x, 'personaSheet', { id: 'user', scope: 'persona', data: p.ext[x.id] });
    if (hasChat()) {
        // Someone wearing nothing (never dressed in this chat) puts on the new starting outfit.
        const cur = currentUser();
        const worn = resolveOutfit(cur.outfit);
        if (!worn.length && !cur.dressed && p.outfit.length) writeCurrentScene(null, { ...cur, outfit: clone(p.outfit), dressed: true });
    }
    updateAutoInjection();
    toastr.success(`Saved ${c.name1}'s character.`, 'NPC Book');
}

export function ensurePersonaButton() {
    const holder = $('#persona_connections_buttons');
    if (!holder.length || $('#npcb_persona_char').length) return;
    const btn = $(`<div id="npcb_persona_char" class="menu_button menu_button_icon" title="NPC Book: starting outfit and sister-extension sheets for the selected persona">
        <i class="icon fa-solid fa-users-viewfinder fa-fw"></i><div>NPC Book</div></div>`);
    holder.append(btn);
    btn.on('click', () => openPersonaCharacter());
}
