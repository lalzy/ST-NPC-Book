// Template changes for the chat's instances: which card fields changed on the template since the instance was
// made or last synced, and a dialog that pulls the fields the user picks into the instance (this chat only).

import { ctx, hasChat } from '../../core/context.js';
import { anyTemplate, libraryOf } from '../../core/libraries.js';
import { extensions } from '../../core/runtime.js';
import { lib, save } from '../../core/settings.js';
import { clone, esc } from '../../core/utils.js';
import { PERSONA_SYNC, SYNC_GROUPS, cardDifferences, cloneScene, syncFromTemplate, syncToTemplate, templateChanges } from '../../logic/instances.js';
import { currentUser, pendingPersonaChanges, personaData } from '../../scene/persona.js';
import { createTemplateFrom, currentScene, patchInstanceEverywhere, writeCurrentScene } from '../../scene/roster.js';
import { updateAutoInjection } from '../../prompt/injection.js';
import { decorateAll } from '../../speakers/decorate.js';
import { renderLibraryList } from '../library/libraryList.js';
import { renderRoster } from './rosterBar.js';

/** The template an instance was copied from (NPC Library or an extension library), or null (a temporary character has none). */
export function templateOf(inst) {
    return inst && !inst.temporary ? anyTemplate(inst.instanceOf ?? inst.id) : null;
}

/** Sync group keys where the instance's template has changed, [] when none (or no template). */
export function pendingTemplateChanges(inst) {
    const t = templateOf(inst);
    return t ? templateChanges(inst, t) : [];
}

export function syncGroupLabel(key) {
    if (key.startsWith('ext:')) {
        const x = extensions.get(key.slice(4));
        return x?.cardTab?.label || x?.label || key.slice(4);
    }
    return [...SYNC_GROUPS, ...PERSONA_SYNC.groups].find(g => g.key === key)?.label || key;
}

// Card text fields are ticked by default; portrait and extension data (often this chat's own state) are not.
const TICKED = new Set(['name', 'color', 'description', 'details', 'dialogue', 'traits', 'profile', 'identity']);

/** The sync dialog: tick which changed groups to copy into this chat. Resolves the ticked keys, or null on Cancel. */
async function pickSyncKeys(head, hint, changes, okButton = 'Sync') {
    const c = ctx();
    const box = $(`<div class="npcb-sync">
        <div>${head}</div>
        <small class="npcb-dim">${hint}</small>
        ${changes.map(k => `<label class="checkbox_label"><input type="checkbox" class="npcb-sync-key" data-key="${esc(k)}" ${TICKED.has(k) ? 'checked' : ''}> ${esc(syncGroupLabel(k))}</label>`).join('')}
    </div>`);
    const ok = await c.callGenericPopup(box, c.POPUP_TYPE.CONFIRM, '', { allowVerticalScrolling: true, okButton, cancelButton: 'Cancel' });
    return ok ? box.find('.npcb-sync-key:checked').map((_, el) => String($(el).data('key'))).get() : null;
}

function syncedToast(keys) {
    if (keys.length) toastr.success(`Synced ${keys.map(syncGroupLabel).join(', ')} from the template for this chat.`, 'NPC Book');
    else toastr.info('Nothing copied. These template changes are marked as seen.', 'NPC Book');
}

/** Dialog: pick which changed template fields to pull into this chat's instance. Resolves true when synced. */
export async function openTemplateSync(id) {
    if (!hasChat()) return false;
    const inst = currentScene().instances[id];
    const t = templateOf(inst);
    if (!inst || !t) return false;
    const changes = templateChanges(inst, t);
    if (!changes.length) { toastr.info(`${inst.name || id}'s template has not changed.`, 'NPC Book'); return false; }
    const keys = await pickSyncKeys(`<b>${esc(inst.name || id)}</b> · <small class="npcb-dim">${esc(id)}</small>`,
        `The template card changed since this chat copied it. Tick what to copy from the template into this chat's ${esc(inst.name || id)}. Unticked fields keep this chat's version (and stop showing as changed until the template changes again). Live state (posture, state, feelings, current outfit) is never changed.`,
        changes);
    if (!keys) return false;
    const scene = cloneScene(currentScene());
    const target = scene.instances[id];
    const tpl = templateOf(target);
    if (!target || !tpl) return false;
    syncFromTemplate(target, tpl, keys, changes);
    writeCurrentScene(scene);
    decorateAll();
    syncedToast(keys);
    return true;
}

/** Can this chat character's card be saved to the NPC Library? Not when its card belongs to an extension library (a Bestiary). */
export function canPushTemplate(inst) { return !!inst && (inst.temporary || !libraryOf(inst.instanceOf ?? inst.id)); }

/**
 * Save a chat character's card to its template in the NPC Library. Without a template one is made; else a warning lists
 * what differs, and the ticked fields of the template are overwritten. `card`: the instance as the caller's inputs hold
 * it; `store()` writes those to the chat once the user agreed. Resolves true when the template was written.
 */
export async function openTemplatePush(card, store) {
    if (!hasChat() || !canPushTemplate(card)) return false;
    const { id } = card;
    const t = templateOf(card);
    if (!t) {
        store();
        const made = createTemplateFrom(currentScene().instances[id]);
        renderLibraryList();
        toastr.success(`Added ${made.name} (${made.id}) to the NPC Library.`, 'NPC Book');
        return true;
    }
    const changes = cardDifferences(card, t);
    if (!changes.length) { toastr.info(`${card.name || id}'s template is already the same.`, 'NPC Book'); return false; }
    const keys = await pickSyncKeys(`<b><i class="fa-solid fa-triangle-exclamation npcb-warn"></i> Overwrite the template of ${esc(card.name || id)}?</b> · <small class="npcb-dim">${esc(t.id)}</small>`,
        'The ticked fields of the template in the NPC Library are replaced with this chat\'s version. This can\'t be undone. Live state (posture, state, feelings, current outfit) is never copied.',
        changes, 'Overwrite');
    if (!keys?.length) return false;
    store();
    const inst = clone(currentScene().instances[id]);
    const own = lib()[t.id];
    if (!inst || !own) return false;
    syncToTemplate(own, inst, keys);
    save();
    patchInstanceEverywhere(id, { templateSync: inst.templateSync });
    renderRoster();
    renderLibraryList();
    toastr.success(`Saved ${keys.map(syncGroupLabel).join(', ')} to ${own.name}'s template.`, 'NPC Book');
    return true;
}

/** Dialog: pick which changed persona fields (its template) to pull into this chat's user. Resolves true when synced. */
export async function openPersonaSync() {
    if (!hasChat()) return false;
    const c = ctx();
    const changes = pendingPersonaChanges();
    if (!changes.length) { toastr.info('Your persona has not changed.', 'NPC Book'); return false; }
    const keys = await pickSyncKeys(`<b>${esc(c.name1)}</b> · <small class="npcb-dim">you</small>`,
        `Your persona changed since this chat copied it. Tick what to copy from the persona into this chat's ${esc(c.name1)}. Unticked fields keep this chat's version (and stop showing as changed until the persona changes again). Live state (posture, current outfit) is never changed.`,
        changes);
    if (!keys) return false;
    const u = JSON.parse(JSON.stringify(currentUser()));
    syncFromTemplate(u, personaData(), keys, changes, PERSONA_SYNC);
    writeCurrentScene(null, u);
    updateAutoInjection();
    syncedToast(keys);
    return true;
}
