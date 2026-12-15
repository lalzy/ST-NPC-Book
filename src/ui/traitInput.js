// One Identity trait's input on a card (library editor, a chat NPC's card).

import { lockedValue } from '../core/lockedTraits.js';
import { esc } from '../core/utils.js';

/** `cls` the input's class; a trait locked by a sister extension (lockedTraits, API 20) is read-only with its value. */
export function traitInputHtml(cls, key, value, locked) {
    const fixed = lockedValue(locked, key);
    // Age is a whole number of years (traitValue).
    const type = String(key).toLowerCase() === 'age' ? ' type="number" min="0" step="1"' : '';
    if (fixed === undefined) return `<label>${esc(key)}<input class="text_pole ${cls}"${type} data-key="${esc(key)}" value="${esc(value ?? '')}"></label>`;
    return `<label>${esc(key)} <small class="npcb-dim">(locked: set by an extension)</small><input class="text_pole ${cls}" data-key="${esc(key)}" value="${esc(fixed)}" disabled></label>`;
}

/**
 * The Identity traits sister extensions lock (lockedTraits, API 20) as read-only fields, for a scene card's State tab
 * (an NPC's, and your own: e.g. the race a character sheet sets). '' when none is locked.
 */
export const lockedStateHtml = (locked) => Object.entries(locked || {})
    .map(([k, v]) => `<label>${esc(k.charAt(0).toUpperCase() + k.slice(1))} <small class="npcb-dim">(locked: set by an extension)</small><input class="text_pole npcb-locked-trait" data-key="${esc(k)}" value="${esc(v)}" disabled></label>`).join('');
