// Popover editor for one NPC instance of the chat: live state and outfit, plus buttons for sister-extension sheets.

import { activeDisplayOverlay, callExt, extsWith, outfitCatalog, sheetLabelOf, sheetSaved } from '../../core/extHooks.js';
import { extensions } from '../../core/runtime.js';
import { settings } from '../../core/settings.js';
import { clone, esc, selectOptions } from '../../core/utils.js';
import { cloneScene } from '../../logic/instances.js';
import { resolveOutfit } from '../../logic/outfit.js';
import { currentScene, removeFromScene, writeCurrentScene } from '../../scene/roster.js';
import { avatarHtml } from '../avatar.js';
import { openInstancePortraitMenuFor } from '../instancePortrait.js';
import { closePopovers, placePopover } from '../popover.js';
import { bindTabs, tabHeadHtml } from '../tabs.js';
import { mountPaperdoll } from '../wardrobe/paperdoll.js';
import { openInstanceCard } from './instanceCard.js';
import { openInstanceExtSheet } from './instanceExtSheet.js';
import { openTemplateSync, pendingTemplateChanges, syncGroupLabel } from './templateSync.js';
import { draftOf, renderSceneTabs, sceneTabByKey, sceneTabExtensions, sceneTabsHtml } from './sceneTabs.js';
import { lockedTraits } from '../../core/lockedTraits.js';
import { lockedStateHtml } from '../traitInput.js';

export function openInstanceEditor(id, anchor) {
    closePopovers();
    const overlay = activeDisplayOverlay();
    const baseScene = overlay?.scene || currentScene();
    const inst = baseScene.instances[id];
    if (!inst) return;
    const t = inst;
    const s = settings();
    const name = t?.name ?? inst.name ?? id;
    const changes = pendingTemplateChanges(inst); // template fields changed since this chat copied (or last synced) them
    // Sister extensions with a chatTab get a tab here (their data is a draft, saved with Save); the others get a sheet button.
    const extTabs = [...extensions.values()].filter(x => x.cardTab && x.chatTab);
    const chatTabOf = (x) => (x.chatTab === true ? {} : x.chatTab);
    const draftExt = {};
    for (const x of extTabs) draftExt[x.id] = clone(inst.ext?.[x.id] ?? (typeof x.defaultData === 'function' ? x.defaultData() : {}));
    // Extra tabs (sceneTabs, API 14): they share the extension's draft with its chatTab, and are saved with it
    const sceneExt = sceneTabExtensions('char');
    for (const { x } of sceneExt) if (draftExt[x.id] === undefined) draftExt[x.id] = draftOf(x, inst.ext?.[x.id]);
    const savedExt = [...new Set([...extTabs, ...sceneExt.map(e => e.x)])];
    const st = sceneTabsHtml(sceneExt);
    // Sister extensions' additions to the head (cardHead, API 19), e.g. a bar showing how this NPC feels about you.
    const heads = extsWith('cardHead').map(x => callExt(x, 'cardHead', { kind: 'char', id, instance: inst, data: inst.ext?.[x.id] ?? null }))
        .filter(h => typeof h === 'string' && h);
    const pop = $(`<div class="npcb-popover npcb-inst" data-npcb-inst="${esc(id)}">
        <div class="npcb-inst-head">${avatarHtml(t, name, 'npcb-ava-md')}
            <div><b>${esc(name)}</b><br><small class="npcb-dim">${esc(id)}${overlay ? ` · ${esc(overlay.label)}` : ''}</small></div>
            ${heads.length ? `<div class="npcb-inst-head-ext">${heads.join('')}</div>` : ''}
        </div>
        <div class="npcb-tabs">${st.firstHeads}<div class="npcb-tab active" data-tab="state">State</div>${tabHeadHtml('outfit', { label: 'Outfit', icon: 'fa-shirt', iconOnly: true })}${extTabs.map(x => tabHeadHtml(`ext:${x.id}`, { label: chatTabOf(x).label || x.cardTab.label || x.id, icon: chatTabOf(x).icon || x.cardTab.icon, iconOnly: !!(chatTabOf(x).iconOnly ?? x.cardTab.iconOnly) })).join('')}${st.heads}</div>
        <div class="npcb-tabpane" data-pane="state">
        ${lockedStateHtml(lockedTraits(inst, 'instance', inst.ext, { forState: true }))}
        <label>Current posture<select class="text_pole npcb-i-posture">${selectOptions(s.postures, inst.posture)}</select></label>
        <label>Current state<select class="text_pole npcb-i-state">${selectOptions(s.states, inst.state)}</select></label>
        <label>Current feelings (inner thoughts)<textarea class="text_pole npcb-i-feelings" rows="3">${esc(inst.feelings)}</textarea></label>
        </div>
        <div class="npcb-tabpane" data-pane="outfit" style="display:none"><div class="npcb-doll-host"></div></div>
        ${extTabs.map(x => `<div class="npcb-tabpane" data-pane="ext:${esc(x.id)}" style="display:none"><div class="npcb-ext-host" data-ext="${esc(x.id)}"></div></div>`).join('')}
        ${st.panes}
        <div class="npcb-row">
            <div class="menu_button npcb-i-save"><i class="fa-solid fa-check"></i> Save</div>
            <div class="menu_button npcb-i-card" title="This chat's own copy of the card"><i class="fa-solid fa-id-card"></i> Card</div>
            ${changes.length ? `<div class="menu_button npcb-i-sync" title="The template card changed: ${esc(changes.map(syncGroupLabel).join(', '))}. Click to pick what to copy into this chat."><i class="fa-solid fa-rotate"></i> Sync</div>` : ''}
            <div class="menu_button npcb-i-remove redWarningBG"><i class="fa-solid fa-user-minus"></i> Remove</div>
        </div>
        <div class="npcb-row">${[...extensions.values()].filter(x => x.cardTab && !x.chatTab).map(x => `<div class="menu_button npcb-i-ext" data-ext="${esc(x.id)}"><i class="fa-solid ${esc(x.personaSheet?.icon || x.cardTab.icon || 'fa-table-list')}"></i> ${esc(sheetLabelOf(x, { instance: inst, data: inst.ext?.[x.id] ?? null }))}</div>`).join('')}</div>
    </div>`);
    pop.on('click', e => e.stopPropagation());
    // Click the portrait: view / replace / crop / regenerate / remove this instance's portrait.
    pop.find('.npcb-inst-head .npcb-ava').attr('title', 'Click to change portrait').addClass('npcb-ava-click');
    pop.on('click', '.npcb-inst-head .npcb-ava', (e) => {
        e.preventDefault();
        e.stopPropagation();
        openInstancePortraitMenuFor(id, e.currentTarget); // the menu opens beside it; this popover stays open
    });
    const outfit0 = resolveOutfit(inst.outfit);
    let draftOutfit = clone(outfit0);
    // Known clothing from sister extensions (e.g. a wardrobe). Its "Edit" action opens their sheet, so close this first.
    const catalog = () => {
        const cat = outfitCatalog({ source: 'editor', kind: 'char', id, subject: inst, ext: { ...(inst.ext || {}), ...draftExt } });
        const run = (a) => {
            if (a.run) { closePopovers(); a.run({ kind: 'char', id, scope: 'instance' }); return; }
            if (draftExt[a.extId] !== undefined) { pop.find(`.npcb-tab[data-tab="ext:${a.extId}"]`).trigger('click'); return; } // its tab is right here
            closePopovers(); openInstanceExtSheet(id, a.extId);
        };
        return { ...cat, actions: cat.actions.map(a => ({ ...a, run: () => run(a) })) };
    };
    bindTabs(pop);
    const doll = mountPaperdoll(pop.find('.npcb-doll-host'), () => draftOutfit, (o) => { draftOutfit = o; }, catalog);
    for (const x of extTabs) {
        const host = pop.find(`.npcb-ext-host[data-ext="${x.id}"]`);
        const render = chatTabOf(x).render || x.cardTab.render;
        try { render(host, { data: draftExt[x.id], template: inst, instance: inst, isNew: false, kind: 'char', id, scope: 'instance' }); } catch (e) { console.error(`[NPC Book] ${x.id} chat tab failed`, e); host.text(`Error: ${e.message}`); }
    }
    renderSceneTabs(pop, sceneExt, draftExt, () => ({ template: inst, instance: inst, isNew: false, kind: 'char', id, scope: 'instance' }));
    pop.on('click', '.npcb-tab', (e) => {
        const tab = String($(e.currentTarget).data('tab'));
        if (tab === 'outfit') doll.refresh(); // shows wardrobe edits made on another tab
        // Extension tabs may ask for room (chatTab.wide): widen the popover while they are open.
        const x = tab.startsWith('ext:') ? extensions.get(tab.slice(4)) : null;
        const wide = !!(x && chatTabOf(x).wide) || !!sceneTabByKey(tab)?.wide;
        pop.toggleClass('npcb-inst-wide', wide).css('width', wide ? 'min(760px, 96vw)' : '');
        placePopover(pop, anchor);
    });
    pop.on('click', '.npcb-i-save', () => {
        const liveOverlay = activeDisplayOverlay();
        const scene = cloneScene(liveOverlay?.scene || currentScene());
        const target = scene.instances[id];
        if (target) {
            if (JSON.stringify(draftOutfit) !== JSON.stringify(outfit0)) target.dressed = true;
            target.outfit = draftOutfit;
            target.posture = String(pop.find('.npcb-i-posture').val() ?? '');
            target.state = String(pop.find('.npcb-i-state').val() ?? '');
            target.feelings = String(pop.find('.npcb-i-feelings').val() ?? '').trim();
            if (savedExt.length) target.ext = { ...(target.ext || {}), ...clone(draftExt) };
            if (liveOverlay?.onSave) liveOverlay.onSave(scene, id);
            else writeCurrentScene(scene);
            for (const x of savedExt) sheetSaved(x, 'cardTab', { id, scope: 'instance', data: draftExt[x.id] });
        }
        closePopovers();
    });
    pop.on('click', '.npcb-i-remove', () => { removeFromScene(id); closePopovers(); });
    pop.on('click', '.npcb-i-card', () => { closePopovers(); openInstanceCard(id); });
    pop.on('click', '.npcb-i-sync', () => { closePopovers(); openTemplateSync(id); });
    pop.on('click', '.npcb-i-ext', (e) => { const x = $(e.currentTarget).data('ext'); closePopovers(); openInstanceExtSheet(id, x); });
    // a scene tab marked first (API 21: a character sheet's Overview) is the one the card opens on
    if (st.first) pop.find(`.npcb-tab[data-tab="${st.first}"]`).trigger('click');
    placePopover(pop, anchor);
}
