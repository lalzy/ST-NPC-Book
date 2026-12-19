// Public API for sister extensions (window.NPCBook) and the npcbook:ready event.

import { getUserAvatar } from '../../../../personas.js';
import { SLOT_LABEL } from './constants.js';
import { ctx, hasChat } from './core/context.js';
import { outfitCatalog, runEntryHooks, transformEntry } from './core/extHooks.js';
import { extensions } from './core/runtime.js';
import { lib, save, settings } from './core/settings.js';
import { customFields, customSections, fieldKey, fieldValue, sourceValue } from './core/fields.js';
import { allTemplates, anyTemplate, idTaken, isRepeatable, libraryOf } from './core/libraries.js';
import { traitsOf } from './core/lockedTraits.js';
import { clone, esc, indent, initials, xa, xt, downloadJson } from './core/utils.js';
import { applyDetailsOverride } from './logic/castList.js';
import { cloneScene, templateFingerprints } from './logic/instances.js';
import { dropEmptyFenceAt, dropEmptyFences, extractJsonKey, parseForgivingJson } from './logic/json.js';
import { resolveRef, nameSimilarity } from './logic/matching.js';
import { applyClothing, applyOutfitChange, exposureSummary, findItem, findItemLoose, makeItem, normOutfitChange, outfitBySlot, resolveOutfit, wearItem } from './logic/outfit.js';
import { profileFromEntry } from './logic/profile.js';
import { SLOTS, STACKING_SLOTS, inferSlots, normalizeSlot, normalizeSlots } from './logic/slots.js';
import { cleanId, normalize, pickEnum, slugify, uniqueId } from './logic/text.js';
import { closestEnum } from './logic/enumMatch.js';
import { updateAutoInjection } from './prompt/injection.js';
import { buildTrackingRules } from './prompt/instructions.js';
import { buildCharBlock } from './prompt/sceneText.js';
import { currentUser, personaData, personaIdentity, personaKey, userIdentity } from './scene/persona.js';
import { pickRandomName } from './logic/namePool.js';
import { addTemporaryToScene, addToScene, currentScene, currentRoster, findInstance, markDead, promptScene, removeFromScene, rosterAtMessage, writeCurrentScene } from './scene/roster.js';
import { speakerParts } from './speakers/turnFormatter.js';
import { avatarHtml } from './ui/avatar.js';
import { injectStyle } from './ui/injectStyle.js';
import { refreshTraitLocks, selectTemplate } from './ui/library/editor.js';
import { openTemplateExtSheet } from './ui/library/extSheet.js';
import { closeLibrary, openLibrary, renderModalButtons } from './ui/library/modal.js';
import { libState } from './ui/library/state.js';
import { openPersonaCharacter } from './ui/persona/personaCharacter.js';
import { closePopovers, placePopover } from './ui/popover.js';
import { openInstanceEditor } from './ui/roster/instanceEditor.js';
import { openTemplateSync, pendingTemplateChanges } from './ui/roster/templateSync.js';
import { openInstanceExtSheet } from './ui/roster/instanceExtSheet.js';
import { isEnemy, renderRoster } from './ui/roster/rosterBar.js';
import { bindTabs } from './ui/tabs.js';
import { playCutscene } from './ui/cutscene.js';
import { readFileAsDataUrl, uploadImage } from './images/imageTools.js';
import { deleteFile, uploadFile } from './files/serverFiles.js';
import { traitValue } from './logic/traitValue.js';

/** API version. 6 added: onTrackerEntry, transformEntry, entryKeys, placeholders, transformInstructions, transformScene,
 *  unregisterExtension, getExtData, setExtData, getUser, refreshPrompts. 7 added: outfitCatalog, onInstanceCreate,
 *  cardTab/personaSheet onSave, render ctx id/scope, sceneXml scene/sceneIds, onTrackerEntry scene, clothing, ui,
 *  getChatScene, getPromptScene, getSettings, openSheet. 8 added chatTab. 9 added modalButton, templateLibrary,
 *  isIdTaken, uniqueTemplateId, getAnyTemplate, getAllTemplates, getCardTabs, libraryOf, addToScene, removeFromScene, closeLibrary, refreshModalButtons.
 *  10 added sceneSide (scene bar split: friendly left, enemies right) and isEnemy.
 *  11 added markDead, and "dead": true in tracker entries (a dead character leaves the scene for good; its instance is kept, marked dead).
 *  12 added fields: values on every NPC card, placed in the card's root / Identity / Profile section, sent to and read from the LLM; getFields.
 *  13 added sections (new card sections next to Identity / Profile), derived fields (dependsOn + derive), getSections, getFieldValue.
 *  14 added sceneTabs: extra tabs on the scene cards (an NPC's and your own popover in the scene bar).
 *  15 added templateChanges and openTemplateSync (a card edited after its character joined this chat).
 *  16 added util.extractJsonKey, util.dropEmptyFences, util.dropEmptyFenceAt. The greeting "characters" reader now removes
 *     only its own key: other keys in the same JSON block stay for sister extensions, and the block / fence go only when empty.
 *  17 added transformReply(text, { messageIndex, swipeId, type }): extensions read and remove their own parts of a reply
 *     before NPC Book reads its tracker block.
 *  18 added pushExtToTemplate (a chat character's extension data copied up to its card; templateLibrary.putExt for
 *     extension libraries) and sheetLabel as a function ({ instance?, template?, data }) -> label.
 *  19 added iconOnly tabs (cardTab, chatTab, sceneTabs) and cardHead({ kind, id, instance, data }) -> html: additions to
 *     the head of a chat NPC's scene card.
 *  20 added lockedTraits({ scope, card, data }) -> { [trait key]: value }: Identity traits an extension decides (read-only
 *     on the cards, its value sent to the LLM and used for portraits), refreshTraitLocks and getTraits.
 *  21 added first: true on a scene tab: it goes before State and the scene card opens on it (a character sheet's Overview),
 *     and lockedTraitsInState: false (an extension that shows its locked traits on its own tab: not repeated on State).
 *  22 added repeatable cards (card repeatable: true, templateLibrary.repeatable: true): several instances of one card in a
 *     scene (goblin, goblin_2…), addToScene(id, { another: true }) and isRepeatable(card).
 *  23 added newNpcBlocked() -> '' | reason: an extension forbids making NPCs by hand for now (the + picker has no New NPC,
 *     the NPC Library's New buttons say why); NPCs already made can still be added, and the LLM's new NPCs still come in.
 *  24 added playCutscene({ title, prompt, text }) -> Promise<text>: a scene narrated on its own by the story LLM, on top of
 *     everything until closed (nothing written to the chat). Only other extensions start one (Progression's milestones).
 *  25 added util.downloadJson(obj, filename): save an object as a JSON file (sister extensions' exports).
 *  26 added text on onTrackerEntry (from the tracker): { user, reply }, the player's last message and the reply itself
 *     (its tracker block cut out), for extensions that read the story (Progression's narrative milestones).
 *  27 added ttrpgRules: the TTRPG Rules drawer (rules templates, libraries, tabs of their own) is NPC Book's; sister
 *     extensions add to it through mountTemplates, rulesSection, librariesSection and tabSection. Also
 *     getPersonaIdentity: the persona's gender, sexuality and sexual experience (only the gender goes to the LLM).
 *  28 added sceneButtons: more than one scene-bar icon per extension.
 *  29 added util.uploadImage(dataUrl, name, folder) -> Promise<path> and util.readFileAsDataUrl(file): sister
 *     extensions keep pictures (Travel's maps) on the server as NPC Book keeps portraits.
 *  30 the persona's identity is a template, like an NPC card: set in Persona Management, copied by each chat's user
 *     (set on the user card), synced on request. getPersonaIdentity() gives this chat's user's, getPersonaIdentity({ scope:
 *     'persona' }) the persona's own.
 *  31 added util.nameSimilarity(a, b) -> 0..1: the name matching NPC Book uses for the LLM's characters, for sister
 *     extensions that match what the LLM wrote against their own libraries (Shops & Quests: a quest).
 *  32 TTRPG templates are NPC Book's: one template (ruleset) for every TTRPG extension, picked at the top of the TTRPG
 *     Rules drawer, per chat (with no chat open: the default for new chats). ttrpgRules.activeTemplateId(),
 *     listTemplates(), templateName(id) and the npcbook:ttrpg-template event; mountTemplates shows an extension's
 *     rules for the template in use (no template picker of its own).
 *  33 removed ttrpgRules (API 27, 32): the TTRPG Rules drawer and the TTRPG templates moved to NPC Book - TTRPG, which
 *     owns the RPG rules now.
 *  34 added createTemporary(def, { active?, type? }) -> id | null: a character for this chat only, made from a JSON card
 *     definition (no card in any library; instance.temporary is true). Greetings: a cast entry's "temporary": { card }.
 *     Main cast / support (instance.cast): a greeting's cast is main unless "type": "support"; everyone else is support.
 *     Only main cast is listed in Known NPCs; anyone out of the scene whose name or role is in the last 4 messages gets
 *     their full <char> block under <mentioned_characters>.
 *  35 fields: llm: false (the card's own, never sent to or read from the LLM), pick / display / pickIcon (chosen with a
 *     button, not typed). Added getSpeakerParts(text) -> [{ speaker, text }]: a reply split into narration and speaker
 *     blocks, in order, for sister extensions that read replies (NPC Book - TTS).
 *  36 added util.uploadFile(blob, name, ext) -> Promise<path> and util.deleteFile(path): sister extensions keep files
 *     (TTS audio) on the server under the user's files, as util.uploadImage keeps pictures.
 *  37 fields and sections (API 12 / 13) are also drawn on a chat NPC's own card (the Card button of its scene-bar
 *     popover), in the same format as the NPC Library card, read from and saved to the instance's ext data.
 *     Before, that card showed only NPC Book's built-in fields.
 *  38 the "age" Identity trait is a whole number of years, stored as its digits ("24"; an ageless being "99999"). The
 *     card input takes only a whole number; any other value (typed, from the LLM or an import) is not stored.
 *  Full contract: EXTENDING.md. */
export const API_VERSION = 38;

/** Open an extension's sheet for one character in a popup. scope: 'instance' (this chat), 'template' (card), 'persona'. */
function openSheet(ref, extId, { scope = 'instance' } = {}) {
    if (scope === 'persona' || scope === 'user') return openPersonaCharacter(`ext:${extId}`, { scope });
    if (scope === 'template') { const id = resolveRef(ref, lib()); return id ? openTemplateExtSheet(id, extId) : undefined; }
    const inst = hasChat() ? findInstance(ref) : null;
    return inst ? openInstanceExtSheet(inst.id, extId) : undefined;
}

/** Open an NPC card in the Library window (on a tab: 'card', 'outfit' or 'ext:<id>'). */
function openCard(id, tab = 'card') {
    if ($('#npcb_library').is(':visible')) selectTemplate(id, false, tab);
    else openLibrary(id, false, tab);
}

function refreshOpenEditor() {
    if ($('#npcb_library').is(':visible') && (libState.selected || libState.isNew)) selectTemplate(libState.selected, libState.isNew);
}

/** Read one extension's data for a character. scope: 'instance' (this chat's NPC), 'template' (library card), 'persona', 'user'. */
function getExtData(ref, extId, { scope = 'instance' } = {}) {
    if (scope === 'persona') return clone(personaData().ext?.[extId] ?? null);
    if (scope === 'user') return hasChat() ? clone(currentUser().ext?.[extId] ?? personaData().ext?.[extId] ?? null) : null;
    if (scope === 'template') { const id = resolveRef(ref, lib()); return clone(id ? lib()[id]?.ext?.[extId] ?? null : null); }
    if (!hasChat()) return null;
    return clone(findInstance(ref)?.ext?.[extId] ?? null);
}

/** Write (and save) one extension's data for a character. Same scopes as getExtData. Returns true when written. */
function setExtData(ref, extId, data, { scope = 'instance' } = {}) {
    if (!extId) throw new Error('setExtData: extId required');
    const value = clone(data);
    if (scope === 'persona') {
        const p = personaData();
        p.ext = { ...(p.ext || {}), [extId]: value };
        save();
        renderRoster();
        return true;
    }
    if (scope === 'user') {
        if (!hasChat()) return false;
        const u = clone(currentUser());
        u.ext = { ...(u.ext || {}), [extId]: value };
        writeCurrentScene(null, u);
        return true;
    }
    if (scope === 'template') {
        const id = resolveRef(ref, lib());
        const t = id ? lib()[id] : null;
        if (!t) return false;
        t.ext = { ...(t.ext || {}), [extId]: value };
        save();
        updateAutoInjection();
        return true;
    }
    if (!hasChat()) return false;
    const scene = cloneScene(currentScene());
    const inst = findInstance(ref, scene);
    if (!inst) return false;
    inst.ext = { ...(inst.ext || {}), [extId]: value };
    writeCurrentScene(scene);
    return true;
}

/**
 * Copy one extension's data of a chat character up to its card (the template it was made from), the other way round
 * from the template sync. `data` (default: the character's own) is also stored on the character, and the card's new
 * state counts as seen, so it does not show as a template change. NPC Library cards are written here; a card in an
 * extension library through its templateLibrary.putExt(id, extId, data). Returns true when written. API 18.
 */
function pushExtToTemplate(ref, extId, data) {
    if (!extId) throw new Error('pushExtToTemplate: extId required');
    if (!hasChat()) return false;
    const inst = findInstance(ref);
    if (!inst) return false;
    const tid = inst.instanceOf ?? inst.id;
    const value = clone(data === undefined ? inst.ext?.[extId] ?? null : data);
    const own = lib()[tid];
    if (own) {
        own.ext = { ...(own.ext || {}), [extId]: value };
        save();
    } else {
        const holder = libraryOf(tid);
        if (typeof holder?.templateLibrary?.putExt !== 'function') return false;
        holder.templateLibrary.putExt(tid, extId, clone(value));
    }
    const card = anyTemplate(tid);
    const scene = cloneScene(currentScene());
    const target = findInstance(inst.id, scene);
    if (!target || !card) return false;
    target.ext = { ...(target.ext || {}), [extId]: value };
    const key = `ext:${extId}`;
    const fp = templateFingerprints(card);
    target.templateSync = { ...(target.templateSync || {}) };
    if (fp[key] !== undefined) target.templateSync[key] = fp[key]; else delete target.templateSync[key];
    writeCurrentScene(scene);
    updateAutoInjection();
    return true;
}

export function exposePublicApi() {
    window.NPCBook = {
        version: API_VERSION,
        apiVersion: API_VERSION,
        /**
         * Register a sister extension. Every member except id is optional. See EXTENDING.md for the full contract.
         * def = { id, label?, defaultData?(),
         *         cardTab?: { label, icon?, render(host, {data, template, isNew, kind}) },
         *         personaSheet?: { label, icon?, render(host, {data, kind, name}) }, sheetLabel?,
         *         sceneXml?({kind, name, id, template, instance, data}) -> string,
         *         instructions?({autoCreate}) -> string, placeholders?: { KEY: () -> string },
         *         fromTracker?(entry, template) -> data,
         *         onTrackerEntry?({kind, source, id, name, entry, data, isNew, instance?, text?}) -> data | undefined,
         *         transformEntry?(entry, {source, messageIndex}) -> entry | null | undefined, entryKeys?: [string],
         *         transformInstructions?(text, info) -> text, transformScene?(text, info) -> text,
         *         transformReply?(text, {messageIndex, swipeId, type}) -> text,
         *         sceneButton?: { icon() -> 'fa-…', title() -> string, active?() -> bool, onClick(anchorEl) },
         *         sceneButtons?: [ the same, one per icon ] (API 28),
         *         fields?: [{ name, place?: 'root'|'identity'|'profile'|<section id>, before?, after?, type?: 'string'|'number'|'boolean', prompt?, key?, placeholder?, instruction?, dependsOn?, derive? }],
         *         sections?: [{ id, label, hint?, before?, after?, prompt? }],
         *         lockedTraits?({ scope, card, data }) -> { [trait key]: value } | null,
         *         newNpcBlocked?() -> '' | reason }
         * sceneButton adds an icon to the scene bar head (next to Add NPC / Folder); active() === false dims it.
         * sceneButtons (API 28) adds several, after sceneButton.
         * Call refreshScene() after changing what it shows.
         * Card/persona `data` objects are mutable drafts; NPC Book saves them when the user presses Save.
         * Registering the same id again replaces the earlier definition.
         */
        registerExtension(def) {
            if (!def?.id) throw new Error('registerExtension: id required');
            extensions.set(def.id, def);
            renderModalButtons();
            refreshOpenEditor();
            renderRoster();
            updateAutoInjection();
        },
        /** Remove a registered extension. Its stored data is kept. Returns true when it was registered. */
        unregisterExtension(id) {
            const had = extensions.delete(id);
            if (had) { renderModalButtons(); refreshOpenEditor(); renderRoster(); updateAutoInjection(); }
            return had;
        },
        /** Redraw the scene bar (and its sister-extension buttons) and refresh injected prompts. */
        refreshScene: () => renderRoster(),
        /**
         * A cutscene (API 24): { title, prompt (what the story LLM narrates, with the chat as context), text (show this,
         * narrate nothing) }. It comes on top of everything (Combat Mode's screen too) and goes when closed, back to what
         * was open. Nothing goes into the chat. Resolves with the narration once closed; one at a time (queued). The
         * narration is shown and resolved without the <npcs> tracker block and without <character_card id> speaker tags (their text
         * kept).
         */
        playCutscene: (opts) => playCutscene(opts),
        /** Re-read lockedTraits for the card open in the Library editor (after the extension's draft data changed). API 20. */
        refreshTraitLocks: () => refreshTraitLocks(),
        /** A card's Identity traits with the locked ones in place. scope: 'template' (library card) or 'instance' (chat NPC). API 20. */
        getTraits(ref, { scope = 'template' } = {}) {
            if (scope === 'template') { const id = resolveRef(ref, lib()); const t = id ? anyTemplate(id) : null; return t ? clone(traitsOf(t, 'template')) : null; }
            const inst = hasChat() ? findInstance(ref) : null;
            return inst ? clone(traitsOf(inst, 'instance')) : null;
        },
        getLibrary: () => lib(),
        getTemplate: (id) => lib()[id] || null,
        /** A card from NPC Book's library or any extension library (templateLibrary), or null. */
        getAnyTemplate: (id) => anyTemplate(id),
        /**
         * What changed on a chat character's card since it joined this chat (or was last synced): sync group keys such as
         * 'description' or 'ext:<extension id>', [] when nothing changed or there is no chat / card. API 15.
         */
        templateChanges: (ref) => { const inst = hasChat() ? findInstance(ref) : null; return inst ? pendingTemplateChanges(inst) : []; },
        /** Open the dialog that pulls a card's changes into this chat's copy. Resolves true when synced. API 15. */
        openTemplateSync: (ref) => { const inst = hasChat() ? findInstance(ref) : null; return inst ? openTemplateSync(inst.id) : Promise.resolve(false); },
        /** Every card: NPC Book's library plus extension libraries ({ [id]: template }, live objects). */
        getAllTemplates: () => allTemplates(),
        /** True when an id is used by NPC Book's library or any extension library. Ids are unique across all of them. */
        isIdTaken: (id) => idTaken(id),
        /** A free id made from a name or id (slugified; "_2", "_3"… added while taken in any library or this chat). */
        uniqueTemplateId: (base) => uniqueId(base, x => idTaken(x) || (hasChat() && !!currentScene().instances[x])),
        /** The extension id whose templateLibrary holds this card, 'npcbook' for NPC Book's own library, or null. */
        libraryOf: (id) => (lib()[String(id ?? '')] ? 'npcbook' : libraryOf(id)?.id ?? null),
        /** Put a card (any library) or this chat's instance into the scene. */
        addToScene: (id, opts) => addToScene(id, opts),
        /**
         * A temporary character (API 34): a new instance in this chat made from a JSON card definition ({ name, id?,
         * description?, traits?, outfit?, ext?, … }, the NPC card shape; name required), never stored as a card. In the
         * scene unless { active: false }. type: 'main' (always known to the LLM) or 'support' (default). Returns its
         * id (made unique across every library and this chat), or null.
         */
        createTemporary: (def, opts) => addTemporaryToScene(def, opts),
        /** Pick a random gender-matched name from the user's loaded Boys/Girls name pools (or '' if disabled / none loaded). Pass { force: true } to ignore the toggle. */
        pickRandomName: ({ gender = '', pronouns = '', usedNames = null, force = false } = {}) => {
            const s = settings();
            if (!force && !s.useNamePool) return '';
            const used = usedNames ?? [
                ...Object.values(allTemplates()).map(x => x?.name),
                ...(hasChat() ? Object.values(currentScene().instances || {}).map(x => x?.name) : []),
            ].filter(Boolean);
            return pickRandomName({ gender, pronouns, boyNames: s.boyNames, girlNames: s.girlNames, usedNames: used });
        },
        isRepeatable: (card) => isRepeatable(card),
        /** Take an NPC out of the scene (its instance stays in the chat). */
        removeFromScene: (id) => removeFromScene(id),
        /** A character died: take it out of this chat's scene and mark its instance dead (card and instance kept). API 11. */
        markDead: (id) => (hasChat() ? markDead(id) : false),
        /** Whether a scene character (id, name or instance) is shown on the enemy side of the scene bar. */
        isEnemy: (ref) => { const inst = ref && typeof ref === 'object' ? ref : (hasChat() ? findInstance(ref) : null); return !!inst && isEnemy(inst); },
        /** Close the NPC Book window. */
        closeLibrary: () => closeLibrary(),
        /**
         * Registered sister extensions' card tabs, so an extension library (e.g. a Bestiary) can show the same tabs as an NPC card:
         * [{ id, label, icon, render(host, ctx), onSave?(info), defaultData() }]. `host` must be a jQuery element.
         */
        getCardTabs: () => [...extensions.values()].filter(x => x?.cardTab && typeof x.cardTab.render === 'function').map(x => ({
            id: x.id, label: x.cardTab.label || x.label || x.id, icon: x.cardTab.icon || 'fa-table-list',
            render: x.cardTab.render, onSave: x.cardTab.onSave,
            defaultData: () => (typeof x.defaultData === 'function' ? x.defaultData() : {}),
        })),
        /** Redraw sister extensions' buttons in the NPC Book window header (after their icon / title / active state changed). */
        refreshModalButtons: () => renderModalButtons(),
        getPersonaData: (extId) => personaData().ext?.[extId] ?? null,
        /** Every registered field (API 12), normalized: [{ extId, name, place, before, after, type, prompt, key, placeholder, instruction }]. */
        getFields: () => customFields().map(f => ({ ...f })),
        /** Every registered section (API 13): [{ extId, id, label, hint, before, after, prompt }]. */
        getSections: () => customSections().map(s => ({ ...s })),
        /** A reply split into narration (speaker null) and <character_card id> speaker blocks, in order (API 35). */
        getSpeakerParts: (text) => speakerParts(text),
        /**
         * One field's value for a character (API 13), derived fields worked out: by prompt name or label of an extension
         * field, or an Identity key / profile field / name / id. scope: 'instance' (this chat, default) or 'template'.
         */
        getFieldValue(ref, name, { scope = 'instance' } = {}) {
            const card = scope === 'template' ? (lib()[resolveRef(ref, lib())] ?? null) : (hasChat() ? findInstance(ref) : null);
            if (!card) return undefined;
            const f = customFields().find(x => fieldKey(x.prompt) === fieldKey(name) || fieldKey(x.name) === fieldKey(name));
            return clone(f ? fieldValue(card, f) : sourceValue(card, name));
        },
        /**
         * Who is in the current scene: [{ id, name, instance }] plus your persona's name.
         * `instance` is the chat's own copy (card fields, ext data, live state): inside a chat, an NPC's data always comes from it.
         */
        getScene: () => ({
            roster: hasChat() ? currentRoster().map(i => ({ id: i.id, name: i.name ?? i.id, instance: i })) : [],
            userName: ctx().name1,
        }),
        /** Who was in the scene at a chat message (for the last message: before + after it): [{ id, name, instance }]. */
        getRosterAt: (idx) => (hasChat() ? rosterAtMessage(Number(idx)) : []).map(i => ({ id: i.id, name: i.name ?? i.id, instance: i })),
        /** The open chat's instance of an NPC (active or not), or null. */
        getInstance: (ref) => (hasChat() ? findInstance(ref) : null),
        /**
         * Pure scene mutation: apply a tracker-style change entry to `targetScene` (without modifying main-chat state).
         * Returns `{ scene, changed }` where `scene` is a cloned, updated scene (or null if the NPC wasn't found).
         */
        applyEntryToScene(targetScene, ref, rawEntry, { source = 'tracker', text = null } = {}) {
            if (!targetScene || !rawEntry || typeof rawEntry !== 'object') return { scene: targetScene, changed: false };
            const scene = cloneScene(targetScene);
            const inst = findInstance(ref, scene);
            if (!inst) return { scene, changed: false };
            const entry = transformEntry({ ...rawEntry, id: inst.id }, { source, messageIndex: (ctx().chat || []).length - 1 });
            if (!entry) return { scene, changed: false };
            const s = settings();
            let changed = false;

            if (entry.dead === true) {
                const at = scene.active.indexOf(inst.id);
                if (at >= 0) scene.active.splice(at, 1);
                inst.dead = true;
                changed = true;
            }
            if (entry.posture !== undefined && entry.posture !== null && String(entry.posture).trim()) {
                const next = closestEnum(entry.posture, s.postures, inst.posture);
                if (next && next !== inst.posture) { inst.posture = next; changed = true; }
            }
            const rawState = entry.state ?? entry.mood;
            if (rawState !== undefined && rawState !== null && String(rawState).trim()) {
                const next = closestEnum(rawState, s.states, inst.state);
                if (next && next !== inst.state) { inst.state = next; changed = true; }
            }
            const rawFeelings = entry.feelings ?? entry.thoughts;
            if (rawFeelings !== undefined && rawFeelings !== null && String(rawFeelings).trim()) {
                const next = String(rawFeelings).trim();
                if (next !== inst.feelings) { inst.feelings = next; changed = true; }
            }
            if (entry.description !== undefined && entry.description !== null && String(entry.description).trim()) {
                const next = String(entry.description).trim();
                if (next !== inst.description) { inst.description = next; changed = true; }
            }
            if (entry.details !== undefined && entry.details !== null) {
                const next = applyDetailsOverride(inst.details, entry.details);
                if (next !== inst.details) { inst.details = next; changed = true; }
            }
            if (entry.traits && typeof entry.traits === 'object' && !Array.isArray(entry.traits)) {
                inst.traits = { ...(inst.traits || {}) };
                for (const [k, v] of Object.entries(entry.traits)) {
                    if (traitValue(k, v)) {
                        const nv = traitValue(k, v);
                        if (inst.traits[k] !== nv) { inst.traits[k] = nv; changed = true; }
                    }
                }
            }
            const prof = profileFromEntry(entry, {});
            for (const [k, v] of Object.entries(prof)) {
                if (v && inst[k] !== v) { inst[k] = v; changed = true; }
            }
            // Outfit: accept "outfit", "clothing", "wearing", OR top-level "wear" / "remove" / "condition"
            const outfitInput = entry.outfit ?? entry.clothing ?? entry.wearing
                ?? ((entry.wear !== undefined || entry.remove !== undefined || entry.condition !== undefined)
                    ? { ...(entry.wear !== undefined ? { wear: entry.wear } : {}), ...(entry.remove !== undefined ? { remove: entry.remove } : {}), ...(entry.condition !== undefined ? { condition: entry.condition } : {}) }
                    : null);
            if (outfitInput !== undefined && outfitInput !== null) {
                const norm = normOutfitChange({ outfit: outfitInput });
                if (norm) {
                    const cat = outfitCatalog({ source, kind: 'char', id: inst.id, subject: inst }) || {};
                    const oc = applyClothing(resolveOutfit(inst.outfit), norm, {
                        conditions: s.conditions,
                        catalog: cat.items || [],
                        strict: !!cat.strict,
                        loose: true,
                    });
                    inst.outfit = oc.outfit;
                    inst.dressed = true;
                    changed = true;
                }
            }
            // Run custom extension fields + every sister extension's onTrackerEntry (Relationships, Wardrobe, RPG, etc.)
            const extBefore = JSON.stringify(inst.ext || {});
            const sceneBeforeJson = JSON.stringify(scene.instances);
            runEntryHooks(
                { kind: 'char', source, id: inst.id, name: inst.name, entry, isNew: false, instance: inst, scene, text },
                (extId) => inst.ext?.[extId],
                (extId, val) => { inst.ext = { ...(inst.ext || {}), [extId]: val }; changed = true; },
            );
            if (!changed && (JSON.stringify(inst.ext || {}) !== extBefore || JSON.stringify(scene.instances) !== sceneBeforeJson)) {
                changed = true;
            }
            return { scene, changed };
        },
        /**
         * Apply a tracker-style change entry directly to this chat's main scene and persist it.
         */
        applyInstanceEntry(ref, rawEntry, opts = {}) {
            if (!hasChat()) return false;
            const { scene, changed } = window.NPCBook.applyEntryToScene(currentScene(), ref, rawEntry, opts);
            if (!changed) return false;
            writeCurrentScene(scene);
            updateAutoInjection();
            return true;
        },
        /** Commit a staged scene (e.g. from Phone when sending the next main-chat message) into the chat's main scene. */
        commitScene(scene) {
            if (!hasChat() || !scene || !scene.instances) return false;
            writeCurrentScene(cloneScene(scene));
            updateAutoInjection();
            return true;
        },
        /** Alias for applyInstanceEntry. */
        updateInstanceState(ref, patch, opts) {
            return window.NPCBook.applyInstanceEntry(ref, patch, opts);
        },
        /** Complete authoritative <char> XML block for an NPC instance (optionally from a staged `scene`). */
        buildCharContext(ref, { scene = null } = {}) {
            if (!hasChat()) return '';
            const inst = scene ? findInstance(ref, scene) : findInstance(ref);
            return inst ? buildCharBlock(inst) : '';
        },
        /** Tracking rules for NPC Book + all installed sister extensions (pass { excludeExtIds: ['phone'] } from Phone). */
        buildTrackingRules: (opts) => buildTrackingRules(opts),
        /** Known clothing catalog (wardrobe) for an NPC instance in this chat, or { items: [], strict: false }. */
        getOutfitCatalog(ref) {
            if (!hasChat()) return { items: [], strict: false };
            const inst = findInstance(ref);
            if (!inst) return { items: [], strict: false };
            const cat = outfitCatalog({ source: 'tracker', kind: 'char', id: inst.id, subject: inst }) || {};
            return { items: clone(cat.items || []), strict: !!cat.strict };
        },
        /** Resolve an id or name (as written by the LLM in <character_card id="…">): this chat's instance first, then the library. */
        resolveNpc: (ref) => (hasChat() ? findInstance(ref)?.id : null) ?? resolveRef(ref, allTemplates()),
        /** This chat's user state (posture, outfit, and `ext` once an extension wrote per-chat user data), or null. */
        getUser: () => (hasChat() ? clone(currentUser()) : null),
        /**
         * { gender, sexuality, sexualExperience } ('' when not filled): this chat's user (its copy of the persona's), or
         * with { scope: 'persona' } (and outside a chat) the persona's own (the template new chats copy).
         */
        getPersonaIdentity: ({ scope } = {}) => (scope !== 'persona' && hasChat() ? userIdentity() : personaIdentity()),
        getExtData,
        setExtData,
        pushExtToTemplate,
        /** Rebuild the injected prompts (after your sceneXml / instructions / placeholders would give different text). */
        refreshPrompts: () => updateAutoInjection(),
        /** The open chat's scene as stored now: { instances: {id: instance}, active: [id] } (read only), or null. */
        getChatScene: () => (hasChat() ? currentScene() : null),
        /** The scene the next prompt describes (during a swipe: the one before the reply being replaced). Read only. */
        getPromptScene: () => (hasChat() ? promptScene() : null),
        /** NPC Book's own settings (read only): postures, states, conditions, traitKeys, … */
        getSettings: () => settings(),
        openSheet,
        openPersonaCharacter,
        saveSettings: save,
        util: { esc, xa, xt, normalize, slugify, indent, clone, uniqueId, pickEnum, closestEnum, cleanId, initials, parseJson: parseForgivingJson, extractJsonKey, dropEmptyFences, dropEmptyFenceAt, downloadJson, uploadImage, readFileAsDataUrl, nameSimilarity, uploadFile, deleteFile },
        /** Clothing model shared by the paperdoll, the tracker and sister extensions (items: {id, name, slots, condition?, note?}). */
        clothing: { SLOTS, SLOT_LABEL, STACKING_SLOTS, inferSlots, normalizeSlot, normalizeSlots, findItem, findItemLoose, makeItem, wearItem, outfitBySlot, resolveOutfit, applyClothing, exposureSummary },
        /** NPC Book's UI building blocks, so sister extensions look the same without copying them. */
        ui: {
            avatarHtml, injectStyle, bindTabs, closePopovers, placePopover, openCard, openInstanceEditor,
            /** Your persona's avatar URL ('' when none). */
            personaAvatar: () => (personaKey() ? getUserAvatar(personaKey()) : ''),
        },
    };
    document.dispatchEvent(new CustomEvent('npcbook:ready', { detail: window.NPCBook }));
}
