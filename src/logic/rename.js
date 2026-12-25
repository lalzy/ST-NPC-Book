// NPC Book — pure logic (no DOM / no SillyTavern imports). Testable in Node.
// Rewrites a reply after the tracker decided who its characters are: speaker-block ids and character names.

import { isTempName } from './namePool.js';
import { SPEAKER_TAG, speakerOpen } from './speakerTag.js';

function escRe(s) { return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }

/** A display name without stray punctuation ("Gandalf the gray!" → "Gandalf the gray"). */
function cleanName(s) { return String(s ?? '').trim().replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, ''); }

const ARTICLE = /^(?:the|an?)\s+/i;

/** The word a character goes by alone ("Lily" of "Lily Hart"), or '' for a name that starts with an article ("The Innkeeper"). */
function firstWord(s) {
    const n = cleanName(s);
    return ARTICLE.test(n) ? '' : n.split(/\s+/)[0] || '';
}

/** Replace every whole-word `from` (case-sensitive by default; case-insensitive when `ci` is true, e.g. temp placeholders). */
function replaceWord(text, from, to, ci = false) {
    if (!from || from === to) return text;
    return text.replace(new RegExp(`(?<![\\p{L}\\p{N}_])${escRe(from)}(?![\\p{L}\\p{N}_])`, ci ? 'giu' : 'gu'), to);
}

/**
 * Point speaker blocks at the real ids: <character_card id="to_be_allocated"> / <character_card id="aldric"> → <character_card id="gandalf">.
 * `idMap`: { writtenId: finalId }. Ids are compared case-insensitively.
 */
export function remapSpeakerIds(text, idMap) {
    const map = new Map(Object.entries(idMap || {}).map(([k, v]) => [String(k).toLowerCase(), v]));
    if (!map.size) return String(text ?? '');
    return String(text ?? '').replace(new RegExp(`(<${SPEAKER_TAG}\\b[^>]*?\\bid\\s*=\\s*)(["']?)([^"'\\s>]+)\\2`, 'gi'), (m, pre, q, id) => {
        const to = map.get(id.toLowerCase());
        return to && to !== id ? `${pre}${q || '"'}${to}${q || '"'}` : m;
    });
}

/**
 * Rename a character in the story text: the full name, then the first name alone
 * ("Aldric Stormcrow" → "Gandalf the gray", "Aldric" → "Gandalf"). Possessives follow ("Aldric's" → "Gandalf's").
 * fullOnly: only the full name, with any article before it, for a name that is a role ("the Gate Guard" → "Hal"; "Gate" stays).
 */
export function renameInText(text, fromName, toName, { fullOnly = false } = {}) {
    const from = cleanName(fromName), to = cleanName(toName);
    if (!from || !to || from.toLowerCase() === to.toLowerCase()) return String(text ?? '');
    const ci = isTempName(from);
    let out = String(text ?? '');
    if (fullOnly) {
        const bare = from.replace(ARTICLE, '');
        for (const art of ['The ', 'the ', 'An ', 'an ', 'A ', 'a ', '']) out = replaceWord(out, art + bare, to, ci);
        return out;
    }
    if (from.includes(' ')) out = replaceWord(out, from, to, ci);
    const f1 = firstWord(from), t1 = firstWord(to) || to;
    if (f1 && t1 && f1.toLowerCase() !== t1.toLowerCase()) out = replaceWord(out, f1, from.includes(' ') ? t1 : (to.includes(' ') ? t1 : to), ci);
    return out;
}

/** True when `name` (without a leading article) or its first word appears as a whole word in any of the texts. */
export function nameMentioned(name, texts) {
    const n = cleanName(name).replace(ARTICLE, '');
    if (!n) return false;
    const res = [n, firstWord(n)].filter(Boolean).map(x => new RegExp(`(?<![\\p{L}\\p{N}_])${escRe(x)}(?![\\p{L}\\p{N}_])`, 'iu'));
    return (texts || []).some(t => res.some(re => re.test(String(t ?? ''))));
}

const ATTR_RE = /([\w-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/g;

/**
 * Speaker tags may only hold an id: <character_card id="ID">. Some models stuff character data into the tag
 * (<character_card id="x" name="..." new="true" posture="..." wardrobe='[...]'>), which breaks it. Each such tag is cut back to
 * its id, and the data it held is returned as tracker-like entries ({ id, name, new, posture, ... }) so nothing is lost.
 * Returns { text, entries }.
 */
export function sanitizeSpeakerTags(text) {
    const entries = [];
    const out = String(text ?? '').replace(new RegExp(`<${SPEAKER_TAG}\\b((?:[^>"']|"[^"]*"|'[^']*')*)>`, 'gi'), (m, body) => {
        const attrs = {};
        for (const a of body.matchAll(ATTR_RE)) attrs[a[1].toLowerCase()] = a[2] ?? a[3] ?? a[4] ?? '';
        const keys = Object.keys(attrs);
        if (keys.length <= 1 && /^\s*id\s*=\s*("[^"]*"|'[^']*'|[^\s"'>]+)\s*$/i.test(body)) return m;
        const id = attrs.id || attrs.name || '';
        if (keys.some(k => k !== 'id')) {
            const e = { id: attrs.id || '' };
            for (const [k, v] of Object.entries(attrs)) {
                if (k === 'id') continue;
                if (k === 'new') { e.new = /^(true|1|yes)$/i.test(v); continue; }
                if (k === 'wardrobe' || k === 'outfit' || k === 'traits') {
                    const t = v.trim();
                    if (/^[[{]/.test(t)) { try { e[k] = JSON.parse(t); continue; } catch { /* plain text below */ } }
                    if (k === 'outfit') { e.outfit = { wear: t.split(',').map(x => x.trim()).filter(Boolean) }; continue; }
                    if (k === 'traits') { e.description = [e.description, t].filter(Boolean).join(' — '); continue; }
                }
                e[k] = v;
            }
            entries.push(e);
        }
        return speakerOpen(String(id).replace(/["<>]/g, ''));
    })
        // A speaker block with nothing in it (e.g. for someone who just died) says nothing: drop it.
        .replace(new RegExp(`\\n?[ \\t]*<${SPEAKER_TAG}\\b[^>]*>\\s*<\\/${SPEAKER_TAG}>[ \\t]*`, 'gi'), '');
    return { text: out, entries };
}
