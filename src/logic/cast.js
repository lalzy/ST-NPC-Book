// NPC Book — pure logic (no DOM / no SillyTavern imports). Testable in Node.
// Main cast and support characters of a chat, and who the LLM is told about when they are not in the scene.
//
//   main    = always known to the LLM: one Known NPCs line each ("NPC: ID: …, Name: …, Role: …").
//   support = not sent while they are out of the scene.
// A greeting's cast entry is main unless its "type" says "support"; every other character is support.
// Either kind, out of the scene, gets its full definition sent while its name or role is in the last messages.

import { nameMentioned } from './rename.js';

export const CAST_TYPES = ['main', 'support'];

/** How many of the latest chat messages are searched for an off-scene character's name or role. */
export const MENTION_DEPTH = 4;

/** 'main' / 'support' from a JSON "type" value (any case, spaces around), else null. */
export function castTypeOf(value) {
    const v = String(value ?? '').trim().toLowerCase();
    return CAST_TYPES.includes(v) ? v : null;
}

/** True for a main cast character (instance.cast === 'main'); anyone else is support. */
export function isMainCast(inst) { return inst?.cast === 'main'; }

/** A main cast character's Known NPCs line: "NPC: ID: x, Name: y, Role: z" (no Role part when it has none). */
export function knownNpcLine(inst, role = '') {
    const r = String(role ?? '').trim();
    return `NPC: ID: ${inst.id}, Name: ${inst.name ?? inst.id}${r ? `, Role: ${r}` : ''}`;
}

const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** True when the whole phrase is in one of the texts (any case, not inside another word). */
export function phraseMentioned(phrase, texts) {
    const p = String(phrase ?? '').trim();
    if (!p) return false;
    const re = new RegExp(`(?<![\\p{L}\\p{N}_])${escRe(p).replace(/\s+/g, '\\s+')}(?![\\p{L}\\p{N}_])`, 'iu');
    return (texts || []).some(t => re.test(String(t ?? '')));
}

/**
 * The scene's characters that are out of the scene, alive, and named in the texts: by name (as speaker matching does,
 * full name or first name) or by role (the whole role). roleOf(instance) gives a character's role.
 * In the scene's instance order.
 */
export function mentionedOffScene(scene, texts, roleOf = (i) => i?.traits?.role) {
    const active = new Set(scene?.active || []);
    return Object.values(scene?.instances || {}).filter(inst => inst && !active.has(inst.id) && !inst.dead
        && (nameMentioned(inst.name ?? inst.id, texts) || phraseMentioned(roleOf(inst), texts)));
}
