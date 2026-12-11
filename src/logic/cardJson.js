// NPC Book — pure logic (no DOM / no SillyTavern imports). Testable in Node.
// An NPC card from a JSON definition: an NPC Library export entry, a temporary character (greeting / API).

import { ID_PATTERN, slugify, uniqueId } from './text.js';

/** The fields every card has, empty. A JSON definition fills in what it has. */
export const CARD_DEFAULTS = Object.freeze({
    portrait: '', description: '', details: '', traits: {}, height: '', pronouns: '', sexuality: '', sexualExperience: '', dialogue: [],
});

/**
 * A card from a JSON definition (a copy: the definition is not changed). It needs a `name`, else null.
 * The id is the definition's (lower case) when valid, else made from the name; while `isTaken(id)` it gets "_2", "_3"…
 * Returns { card, renamed } (renamed: the id was taken and changed).
 */
export function cardFromJson(raw, isTaken = () => false) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw) || !String(raw.name ?? '').trim()) return null;
    const def = JSON.parse(JSON.stringify(raw));
    let id = String(def.id ?? '').trim().toLowerCase();
    if (!ID_PATTERN.test(id)) id = slugify(def.name);
    const renamed = isTaken(id);
    if (renamed) id = uniqueId(id, isTaken);
    return { card: { ...JSON.parse(JSON.stringify(CARD_DEFAULTS)), ...def, id }, renamed };
}
