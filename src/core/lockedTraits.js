// Identity traits a sister extension decides (API 20): e.g. a character sheet that owns the character's race.
// A locked trait is shown read-only on the card, sent to the LLM and used for portraits with the extension's value,
// and saved with that value. It stays locked only while the extension says so (returns it).

import { extensions } from './runtime.js';

const fieldKey = (k) => String(k ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');

/**
 * The Identity traits sister extensions lock on a card: { [trait key]: value }. `scope`: 'template' (a library card),
 * 'instance' (a chat's NPC) or 'user' (you in this chat). `ext` overrides the card's extension data (an editor's unsaved draft).
 */
export function lockedTraits(card, scope = 'template', ext = card?.ext, { forState = false } = {}) {
    const out = {};
    if (!card) return out;
    for (const def of extensions.values()) {
        if (typeof def.lockedTraits !== 'function') continue;
        // the scene card's State tab: not the traits of an extension that shows them on its own tab (API 21 lockedTraitsInState: false)
        if (forState && def.lockedTraitsInState === false) continue;
        let got = null;
        try { got = def.lockedTraits({ scope, card, data: ext?.[def.id] ?? null }); } catch (e) { console.warn(`[NPC Book] ${def.id} lockedTraits failed`, e); }
        for (const [k, v] of Object.entries(got || {})) {
            if (v === null || v === undefined) continue;
            // written under the card's own spelling of that key when it has one ("Race" / "race")
            const key = Object.keys(card.traits || {}).find(x => fieldKey(x) === fieldKey(k)) ?? k;
            out[key] = String(v);
        }
    }
    return out;
}

/** A card's Identity traits with the locked ones (lockedTraits) in place. */
export const traitsOf = (card, scope = 'template', ext = card?.ext) => ({ ...(card?.traits || {}), ...lockedTraits(card, scope, ext) });

/** Is the trait `key` locked in `locked` (a lockedTraits result)? Its value, else undefined. */
export const lockedValue = (locked, key) => {
    const k = Object.keys(locked || {}).find(x => fieldKey(x) === fieldKey(key));
    return k === undefined ? undefined : locked[k];
};
