// Chat scene state per chat message: the chat's NPC instances and which of them are active.
// Stored in each message snapshot (extra.npc_book.pre / .post), so swipes roll back and branches inherit the chat's instances.

import { MODULE } from '../constants.js';
import { ctx, hasChat, meta } from '../core/context.js';
import { instanceCreated } from '../core/extHooks.js';
import { newNpcFolder, registerFolder } from '../core/folders.js';
import { allTemplates, idTaken, isRepeatable, storeNewCard } from '../core/libraries.js';
import { runtime } from '../core/runtime.js';
import { save, settings } from '../core/settings.js';
import { clone } from '../core/utils.js';
import { castTypeOf } from '../logic/cast.js';
import { activeInstances, addTemporary, attachInstance, cloneScene, instanceFromTemplate, templateFingerprints, templateFromInstance, toScene } from '../logic/instances.js';
import { isTempName, pickRandomName } from '../logic/namePool.js';
import { renameInText } from '../logic/rename.js';
import { uniqueId } from '../logic/text.js';
import { resolveRef } from '../logic/matching.js';
import { renderRoster } from '../ui/roster/rosterBar.js';
import { currentUser } from './persona.js';

export function snapOf(msg) { return msg?.extra?.[MODULE] ?? null; }

const hasScene = (s) => !!s && s.post !== undefined && s.post !== null;

/** Options for creating an instance from a template (starting posture / state / outfit condition, extension setup). */
export function instanceOpts() {
    const s = settings();
    return { postures: s.postures, states: s.states, conditions: s.conditions, onCreate: instanceCreated };
}

/** Scene as of the end of the chat (latest message snapshot, else chat base). */
export function currentScene() {
    const chat = ctx().chat || [];
    for (let i = chat.length - 1; i >= 0; i--) {
        const s = snapOf(chat[i]);
        if (hasScene(s)) return toScene(s.post);
    }
    return toScene(meta()?.base);
}

export function sceneBefore(idx) {
    const chat = ctx().chat || [];
    for (let i = Math.min(idx, chat.length) - 1; i >= 0; i--) {
        const s = snapOf(chat[i]);
        if (hasScene(s)) return toScene(s.post);
    }
    return toScene(meta()?.base);
}

/** Scene the prompt should use for the generation in progress. */
export function promptScene() {
    if (runtime.genCtx?.pre && runtime.genCtx.idx === undefined) return toScene(runtime.genCtx.pre);
    return currentScene();
}

/** Active instances at the end of the chat (who is in the scene now). */
export function currentRoster() { return activeInstances(currentScene()); }

/** Active instances the prompt should describe. */
export function promptRoster() { return activeInstances(promptScene()); }

/** The chat's instance for an id or name (active or not), or null. Never falls back to a template. */
export function findInstance(ref, scene = currentScene()) {
    const sc = toScene(scene);
    const id = resolveRef(ref, sc.instances);
    return id ? sc.instances[id] : null;
}

/**
 * Write a manual edit into the outcome (post) of the last message, all swipes. null = keep the current scene.
 * The message's starting scene (pre) is never touched: swiping replays from the end of the previous message.
 */
export function writeCurrentScene(scene, user) {
    if (scene === null) scene = currentScene();
    if (user === undefined) user = currentUser();
    const c = ctx();
    const chat = c.chat || [];
    const m = meta();
    if (!m) return;
    if (!chat.length) {
        m.base = clone(scene);
        m.baseUser = clone(user);
    } else {
        const msg = chat[chat.length - 1];
        const apply = (extra) => {
            const s = extra[MODULE] ?? (extra[MODULE] = {});
            s.post = clone(scene);
            s.postUser = clone(user);
        };
        msg.extra = msg.extra || {};
        apply(msg.extra);
        if (Array.isArray(msg.swipe_info)) for (const si of msg.swipe_info) { if (si) { si.extra = si.extra || {}; apply(si.extra); } }
    }
    c.saveMetadataDebounced?.();
    c.saveChat?.();
    renderRoster();
}

/** Who was in the scene at a chat message (for the last message: before + after it), as that message's instances. */
export function rosterAtMessage(idx) {
    const chat = ctx().chat || [];
    for (let i = Math.min(idx, chat.length - 1); i >= 0; i--) {
        const sn = snapOf(chat[i]);
        if (!hasScene(sn)) continue;
        const post = toScene(sn.post);
        if (i === idx && sn.pre) {
            const pre = toScene(sn.pre);
            return [...new Set([...pre.active, ...post.active])].map(id => post.instances[id] ?? pre.instances[id]).filter(Boolean);
        }
        return activeInstances(post);
    }
    return [];
}

/** Put an NPC in the scene: the chat's own instance first, else a new instance from the template. */
export function addToScene(id, { another = false } = {}) {
    if (!hasChat()) return;
    const scene = cloneScene(currentScene());
    // one more of a repeatable card (API 22): a new instance of it (goblin_2), its own copy of the card
    if (another && isRepeatable(scene.instances[id] || allTemplates()[id])) {
        const tid = scene.instances[id]?.instanceOf ?? id;
        const all = allTemplates();
        const card = all[tid] || { ...scene.instances[id], id: tid };
        const nid = uniqueId(tid, x => !!all[x] || !!scene.instances[x]);
        const inst = instanceFromTemplate(card, instanceOpts());
        inst.id = nid;
        scene.instances[nid] = inst;
        scene.active.push(nid);
        writeCurrentScene(scene);
        return nid;
    }
    if (scene.active.includes(id)) return;
    if (!attachInstance(scene, id, allTemplates(), instanceOpts())) return;
    writeCurrentScene(scene);
    return id;
}

/**
 * A temporary character in this chat, from a JSON card definition (see addTemporary): in the scene unless
 * active: false, never stored as a card. type: 'main' / 'support' (default support). Returns its id, or null (no chat,
 * or no name in the definition).
 */
export function addTemporaryToScene(def, { active = true, type = null } = {}) {
    if (!hasChat()) return null;
    const s = settings();
    const scene = cloneScene(currentScene());
    let nextDef = def;
    if (s.useNamePool && def && typeof def === 'object' && (!String(def.name ?? '').trim() || isTempName(def.name))) {
        const usedNames = [
            ...Object.values(allTemplates()).map(x => x?.name),
            ...Object.values(scene.instances || {}).map(x => x?.name),
        ].filter(Boolean);
        const picked = pickRandomName({
            gender: def.traits?.gender || def.traits?.sex || def.gender || '',
            pronouns: def.pronouns || '',
            boyNames: s.boyNames,
            girlNames: s.girlNames,
            usedNames,
        });
        if (picked) {
            const oldName = String(def.name ?? '').trim();
            nextDef = { ...def, name: picked };
            if (oldName && nextDef.description) nextDef.description = renameInText(nextDef.description, oldName, picked);
            if (oldName && nextDef.details) nextDef.details = renameInText(nextDef.details, oldName, picked);
        }
    }
    const made = addTemporary(scene, nextDef, { ...instanceOpts(), isTaken: idTaken, active, cast: castTypeOf(type), traitKeys: s.traitKeys });
    if (!made) return null;
    writeCurrentScene(scene);
    return made.instance.id;
}

/** A character died: out of the scene, and its instance marked dead (the card and the instance are kept). */
export function markDead(id) {
    const scene = cloneScene(currentScene());
    const key = resolveRef(id, scene.instances) || id;
    scene.active = scene.active.filter(x => x !== key);
    if (scene.instances[key]) scene.instances[key] = { ...scene.instances[key], dead: true };
    writeCurrentScene(scene);
    return !!scene.instances[key];
}

/** Take an NPC out of the scene. Its instance stays in the chat. */
export function removeFromScene(id) {
    const scene = cloneScene(currentScene());
    scene.active = scene.active.filter(x => x !== id);
    writeCurrentScene(scene);
}

/** Change one instance in every stored scene of this chat (e.g. a generated portrait). Returns true when something changed. */
export function patchInstanceEverywhere(id, patch) {
    const c = ctx();
    const m = meta();
    let changed = false;
    const fix = (holder, key) => {
        if (!holder || holder[key] === undefined || holder[key] === null) return;
        const sc = toScene(holder[key]);
        if (!sc.instances[id]) return;
        Object.assign(sc.instances[id], patch);
        holder[key] = sc;
        changed = true;
    };
    if (m) fix(m, 'base');
    for (const msg of c.chat || []) {
        for (const extra of [msg?.extra, ...(Array.isArray(msg?.swipe_info) ? msg.swipe_info.map(si => si?.extra) : [])]) {
            const sn = extra?.[MODULE];
            if (sn) { fix(sn, 'pre'); fix(sn, 'post'); }
        }
    }
    if (runtime.genCtx?.pre) fix(runtime.genCtx, 'pre');
    if (changed) { c.saveMetadataDebounced?.(); c.saveChat?.(); }
    return changed;
}

/**
 * Make an NPC Library card from a chat character that has none (a temporary one, or its card was deleted), in the folder
 * new NPCs go to. The chat keeps its instance, now a copy of that card, in every stored scene (so a swipe does not
 * undo the link). Returns the card.
 */
export function createTemplateFrom(inst) {
    const card = templateFromInstance(inst, { id: uniqueId(inst.instanceOf ?? inst.id, idTaken), folder: newNpcFolder() });
    registerFolder(card.folder);
    storeNewCard(card);
    save();
    patchInstanceEverywhere(inst.id, { temporary: false, instanceOf: card.id, templateSync: templateFingerprints(card) });
    renderRoster();
    return card;
}
