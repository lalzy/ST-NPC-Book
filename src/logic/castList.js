// NPC Book — pure logic (no DOM / no SillyTavern imports). Testable in Node.
// Greeting starting-cast block: parsing and applying intro overrides.

import { extractJsonKey } from './json.js';
import { applyClothing } from './outfit.js';
import { normalizeSlot } from './slots.js';
import { normalize } from './text.js';
import { closestEnum } from './enumMatch.js';

/** Turn the parsed "characters" array into [{ ref, overrides }]. Every entry must be an object with an "id". */
export function castEntries(list) {
    if (!Array.isArray(list)) throw new Error('"characters" must be an array');
    return list.map((x, n) => {
        if (!x || typeof x !== 'object' || Array.isArray(x) || typeof x.id !== 'string' || !x.id.trim()) {
            throw new Error(`entry ${n + 1} needs an "id", e.g. {"id": "suzie"}`);
        }
        const { id, ...overrides } = x;
        return { ref: id.trim(), overrides };
    });
}

/**
 * Finds the starting-cast "characters" key in a greeting:
 *   ```json
 *   {
 *     "characters": [
 *       {"id": "suzie", "posture": "sitting", "clothing": {"bottom-outer": "jeans"}},
 *       {"id": "tom"}
 *     ],
 *     "phone": { ... }
 *   }
 *   ```
 * Only NPC Book's own key ("characters" and its list) is removed. Other keys in the same block (a sister extension's
 * "phone", a "location"...) are left in place for whoever reads them. When nothing else is in the block, the braces go
 * too, and the code fence when nothing but whitespace and its "json" tag would be left inside it.
 * `"characters"` must be a top-level key of the block, or start its own line. On any error the greeting is left unchanged.
 * Returns { found, entries: [{ref, overrides}], cleaned, error }.
 */
export function extractCharacterList(text) {
    const src = String(text ?? '');
    const ex = extractJsonKey(src, 'characters');
    // Only a list is NPC Book's: "characters" holding anything else belongs to someone else and is left alone.
    if (!ex.found || !/^\s*\[/.test(ex.raw)) return { found: false, entries: [], cleaned: src, error: null };
    const fail = (error) => ({ found: true, entries: [], cleaned: src, error });
    if (ex.error) return fail(/unclosed/.test(ex.error) ? 'unclosed [ in "characters"' : ex.error);
    let entries;
    try { entries = castEntries(ex.value); } catch (e) { return fail(e?.message || String(e)); }
    return { found: true, entries, cleaned: ex.cleaned, error: null };
}

/**
 * Apply a clothing override to an outfit (see applyClothing in outfit.js for the accepted shapes). Items are matched
 * loosely against `catalog` (known items, e.g. a wardrobe) and what is worn; anything else is created as a new item
 * (returned in `added`), unless `strict`. Returns { outfit, added, warnings }.
 */
export function applyClothingOverride(outfit, value, { conditions = ['Worn'], catalog = [], strict = false } = {}) {
    const r = applyClothing(outfit, value, { conditions, catalog, strict, loose: true });
    const warnings = [...r.warnings, ...r.rejected.map(x => `"${x}" is not allowed (not in the wardrobe)`)];
    return { outfit: r.outfit, added: r.created, warnings };
}

const OVERRIDE_FIELDS = {
    posture: ['posture', 'pose', 'position'],
    state: ['state', 'mood'],
    feelings: ['feelings', 'feeling', 'thoughts'],
    details: ['details', 'detail'],
    clothing: ['clothing', 'clothes', 'outfit', 'wearing', 'wear'],
};

/**
 * Apply a details override to an instance's existing details.
 * - Plain string: replaces details.
 * - Object: supports { mode: "append" | "prepend" | "replace", text (or value/content/details), separator? },
 *   as well as shorthands like { append: "..." } / { prepend: "..." }. Omitting mode defaults to replace.
 */
export function applyDetailsOverride(current, value, warnings = []) {
    const base = String(current ?? '').trim();
    if (value === null || value === undefined || typeof value !== 'object' || Array.isArray(value)) {
        return String(value ?? '').trim();
    }
    const get = (...names) => {
        for (const [k, val] of Object.entries(value)) {
            if (names.includes(normalize(k).replace(/[\s-]+/g, '_'))) return val;
        }
        return undefined;
    };
    const rawMode = get('mode');
    const rawSep = get('separator', 'sep');
    const sep = rawSep === undefined ? '\n\n' : String(rawSep);
    let text = get('text', 'value', 'content', 'details', 'detail');
    let inferredMode = 'replace';
    if (text === undefined) {
        const app = get('append', 'add');
        const pre = get('prepend');
        const rep = get('replace', 'overwrite', 'set');
        if (app !== undefined) { text = app; inferredMode = 'append'; }
        else if (pre !== undefined) { text = pre; inferredMode = 'prepend'; }
        else if (rep !== undefined) { text = rep; inferredMode = 'replace'; }
    }
    const mode = rawMode !== undefined ? String(rawMode).trim().toLowerCase() : inferredMode;
    const txt = String(text ?? '').trim();
    if (mode === 'replace' || mode === 'overwrite' || mode === 'set') return txt;
    if (mode === 'append' || mode === 'add') return !txt ? base : (base ? `${base}${sep}${txt}` : txt);
    if (mode === 'prepend') return !txt ? base : (base ? `${txt}${sep}${base}` : txt);
    warnings.push(`details: unknown mode "${rawMode}" (expected "append", "prepend", or "replace")`);
    return base;
}

/**
 * Apply intro-cast overrides ({posture, state, feelings, details, clothing, or slot keys directly}) to a scene instance.
 * Posture / state use the list value when it matches (case-insensitive), otherwise the text as written.
 * Returns { instance, added (clothing made up for this greeting), warnings }.
 */
export function applyCastOverrides(inst, overrides, { catalog = [], strict = false, postures = [], states = [], conditions = ['Worn'] } = {}) {
    const out = { ...inst, outfit: (inst?.outfit || []).map(x => ({ ...x })) };
    const added = [];
    const warnings = [];
    const asEnum = (v, list) => { const t = String(v ?? '').trim(); return t ? closestEnum(t, list, t) : ''; };
    const dress = (v) => {
        const r = applyClothingOverride(out.outfit, v, { conditions, catalog, strict });
        out.outfit = r.outfit; added.push(...r.added); warnings.push(...r.warnings);
    };
    for (const [rawK, v] of Object.entries(overrides || {})) {
        const k = normalize(rawK).replace(/[\s-]+/g, '_');
        const field = Object.keys(OVERRIDE_FIELDS).find(f => OVERRIDE_FIELDS[f].includes(k));
        if (field === 'posture') out.posture = asEnum(v, postures);
        else if (field === 'state') out.state = asEnum(v, states);
        else if (field === 'feelings') out.feelings = String(v ?? '').trim();
        else if (field === 'details') out.details = applyDetailsOverride(out.details, v, warnings);
        else if (field === 'clothing') dress(v);
        else if (normalizeSlot(rawK)) dress({ [rawK]: v });
        else warnings.push(`unknown field "${rawK}"`);
    }
    return { instance: out, added, warnings };
}
