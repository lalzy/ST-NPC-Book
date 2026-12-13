// NPC Book — pure logic (no DOM / no SillyTavern imports). Testable in Node.
// Random name pool parsed from Boys / Girls CSV files (name, spelling_variants, nicknames).

import { normalize } from './text.js';

/** Parse one RFC-4180 CSV line (handles quoted fields and doubled quotes ""). */
function parseCsvRow(line) {
    const out = [];
    let cur = '';
    let inQ = false;
    for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        if (inQ) {
            if (ch === '"') {
                if (line[i + 1] === '"') { cur += '"'; i++; } else inQ = false;
            } else cur += ch;
        } else if (ch === '"') {
            inQ = true;
        } else if (ch === ',') {
            out.push(cur);
            cur = '';
        } else {
            cur += ch;
        }
    }
    out.push(cur);
    return out;
}

/** Split a cell of space/semicolon/pipe-separated variants or nicknames into clean name tokens. */
function splitNameTokens(cell) {
    return String(cell ?? '')
        .split(/[\s,;|/]+/)
        .map(s => s.trim())
        .filter(s => s && /^[\p{L}][\p{L}'-]*$/u.test(s));
}

/**
 * Parse a Boys or Girls names CSV into a deduplicated list of names, spelling variants, and nicknames.
 * Supports structured CSVs with header columns `name`, `spelling_variants`, `nicknames` (case-insensitive),
 * as well as simple single-column or newline-separated name lists without a header.
 */
export function parseNamesCsv(text) {
    const lines = String(text ?? '').replace(/^\uFEFF/, '').split(/\r?\n/).map(l => l.trim()).filter(Boolean);
    if (!lines.length) return [];

    const firstRow = parseCsvRow(lines[0]).map(c => c.trim().toLowerCase().replace(/[\s-]+/g, '_'));
    const nameIdx = firstRow.indexOf('name');
    const varIdx = firstRow.findIndex(h => ['spelling_variants', 'variants', 'spelling_variant'].includes(h));
    const nickIdx = firstRow.findIndex(h => ['nicknames', 'nickname'].includes(h));
    const hasHeader = nameIdx >= 0 || firstRow.includes('rank');

    const seen = new Set();
    const out = [];
    const add = (raw) => {
        const clean = String(raw ?? '').trim();
        if (!clean || !/^[\p{L}]/u.test(clean)) return;
        const key = clean.toLowerCase();
        if (seen.has(key)) return;
        seen.add(key);
        out.push(clean);
    };

    const start = hasHeader ? 1 : 0;
    const col = nameIdx >= 0 ? nameIdx : 0;
    for (let i = start; i < lines.length; i++) {
        const row = parseCsvRow(lines[i]);
        if (hasHeader) {
            if (row[col]) add(row[col]);
            if (varIdx >= 0 && row[varIdx]) splitNameTokens(row[varIdx]).forEach(add);
            if (nickIdx >= 0 && row[nickIdx]) splitNameTokens(row[nickIdx]).forEach(add);
        } else {
            for (const cell of row) splitNameTokens(cell).forEach(add);
        }
    }
    return out;
}

/** Parse a free-form text list of names (one per line, or comma/semicolon-separated), deduplicated. */
export function parseNameLines(text) {
    const seen = new Set();
    const out = [];
    for (const raw of String(text ?? '').split(/[\r\n,;]+/)) {
        const clean = raw.trim();
        if (!clean || !/^[\p{L}]/u.test(clean)) continue;
        const key = clean.toLowerCase();
        if (seen.has(key)) continue;
        seen.add(key);
        out.push(clean);
    }
    return out;
}

/** True when a name is a temporary placeholder written by the LLM ("to_be_allocated", "NEW_NPC_1", etc.). */
export function isTempName(name) {
    const n = String(name ?? '').trim().toLowerCase().replace(/^\[|\]$/g, '');
    return /^(to_be_allocated|new_npc|temp_name|npc_name|placeholder|unnamed)(?:[_-\s]?\d+)?$/.test(n);
}

/** Determine 'female' | 'male' | 'any' from gender text and/or pronouns. */
export function genderBucket(gender, pronouns = '') {
    const check = (s) => {
        const t = String(s ?? '').trim().toLowerCase();
        if (!t) return null;
        if (/\b(female|woman|girl|lady|feminine|f|she|her|hers)\b/.test(t)) return 'female';
        if (/\b(male|man|boy|gentleman|masculine|m|he|him|his)\b/.test(t)) return 'male';
        return null;
    };
    return check(gender) ?? check(pronouns) ?? 'any';
}

/**
 * Pick a random name matching gender/pronouns from the Boys / Girls pools, avoiding `usedNames` when possible.
 * Returns '' if no matching pool is loaded (never assigns a boy name to a female or a girl name to a male).
 */
export function pickRandomName({ gender = '', pronouns = '', boyNames = [], girlNames = [], usedNames = [], rng = Math.random } = {}) {
    const boys = Array.isArray(boyNames) ? boyNames : [];
    const girls = Array.isArray(girlNames) ? girlNames : [];
    const bucket = genderBucket(gender, pronouns);
    const pool = bucket === 'female' ? girls : bucket === 'male' ? boys : [...boys, ...girls];
    if (!pool.length) return '';

    const used = new Set((usedNames || []).map(normalize).filter(Boolean));
    const available = used.size ? pool.filter(n => !used.has(normalize(n))) : pool;
    const source = available.length ? available : pool;
    const idx = Math.min(source.length - 1, Math.max(0, Math.floor(rng() * source.length)));
    return source[idx] || '';
}
