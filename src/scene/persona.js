// Persona (user) scene state: starting outfit, current posture and outfit.

import { user_avatar } from '../../../../../personas.js';
import { ctx, meta } from '../core/context.js';
import { runtime } from '../core/runtime.js';
import { settings } from '../core/settings.js';
import { startingOutfit } from '../logic/outfit.js';
import { snapOf } from './roster.js';

// ── persona ("user") state ──
export function personaKey() { return user_avatar || ''; }
export function personaData(key = personaKey()) {
    const s = settings();
    if (!s.personas[key]) s.personas[key] = { outfit: [] };
    const p = s.personas[key];
    return p;
}
function freshUser(prev) {
    const s = settings();
    const p = personaData();
    const outfit = startingOutfit(p);
    return { persona: personaKey(), posture: prev?.posture ?? s.postures[0] ?? '', outfit, dressed: outfit.length > 0, absent: !!prev?.absent };
}
/**
 * Make a stored user state usable for the current persona.
 * An empty outfit that was never deliberately set ("dressed" false/missing) falls back to the starting outfit.
 */
export function adaptUser(u) {
    if (!u || u.persona !== personaKey()) return freshUser(u);
    if (!u.dressed && !(u.outfit || []).length) {
        const f = freshUser(u);
        if (f.outfit.length) return { ...u, outfit: f.outfit, dressed: true };
    }
    return u;
}
/**
 * Who the persona is: gender, sexuality and sexual experience ('' when not filled). The persona's own, the same in
 * every chat. Only the gender is sent to the LLM; sister extensions read all three (getPersonaIdentity).
 */
export function personaIdentity(key = personaKey()) {
    const p = personaData(key);
    return { gender: String(p.gender ?? '').trim(), sexuality: String(p.sexuality ?? '').trim(), sexualExperience: String(p.sexualExperience ?? '').trim() };
}
export function currentUser() {
    const chat = ctx().chat || [];
    for (let i = chat.length - 1; i >= 0; i--) {
        const sn = snapOf(chat[i]);
        if (sn?.postUser) return adaptUser(sn.postUser);
    }
    return adaptUser(meta()?.baseUser);
}
export function userBefore(idx) {
    const chat = ctx().chat || [];
    for (let i = Math.min(idx, chat.length) - 1; i >= 0; i--) {
        const sn = snapOf(chat[i]);
        if (sn?.postUser) return adaptUser(sn.postUser);
    }
    return adaptUser(meta()?.baseUser);
}
/** Whether the user (persona) is in the scene. Stored per chat message with the rest of the user state, so it rolls back with swipes. */
export function userInScene(u = currentUser()) { return !u?.absent; }

/** Put the user in the scene or take them out. Posture and outfit are kept. */
export function setUserInScene(inScene) { return { ...currentUser(), absent: !inScene }; }

export function promptUser() {
    if (runtime.genCtx?.preUser && runtime.genCtx.idx === undefined) return adaptUser(runtime.genCtx.preUser);
    return currentUser();
}

export function personaDescription() {
    const c = ctx();
    const raw = c.powerUserSettings?.persona_description || '';
    return c.substituteParams(raw);
}
