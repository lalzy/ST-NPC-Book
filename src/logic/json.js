// NPC Book — pure logic (no DOM / no SillyTavern imports). Testable in Node.
// Lenient JSON reading for model output: repair, bracket matching, salvaging intact objects.

/**
 * Rescue the intact top-level {...} objects from broken JSON, e.g. an array where one entry is malformed
 * ("gender": 48, 48) or the generation was cut off mid-array. Broken objects are skipped.
 */
export function salvageObjects(text) {
    const s = String(text ?? '');
    const out = [];
    out.skipped = 0;
    out.repaired = 0;
    let depth = 0;
    let arr = 0; // open [ inside the current entry
    let inStr = false;
    let start = -1;
    for (let i = 0; i < s.length; i++) {
        const ch = s[i];
        if (inStr) { if (ch === '\\') i++; else if (ch === '"') inStr = false; continue; }
        if (ch === '"') { inStr = true; continue; }
        if (ch === '{') {
            // A new entry starting on its own line while the previous one is still open: the model left out a "}".
            // Close the previous entry there (adding the missing braces) and start the new one.
            if (depth > 0 && arr === 0 && start >= 0 && /[,}][ \t]*\r?\n[ \t]*$/.test(s.slice(Math.max(start, i - 40), i)) && /^\{\s*"(?:id|name|new)"\s*:/.test(s.slice(i, i + 40))) {
                const chunk = s.slice(start, i).replace(/[\s,]*$/, '') + '}'.repeat(depth);
                let o = null;
                try { o = parseLenientJson(chunk); } catch { o = dropBrokenParts(chunk); }
                if (o && typeof o === 'object' && !Array.isArray(o)) { out.push(o); out.repaired++; } else out.skipped++;
                depth = 0;
                arr = 0;
            }
            if (depth === 0) start = i;
            depth++;
        }
        else if (ch === '[' && depth > 0) arr++;
        else if (ch === ']' && depth > 0 && arr > 0) arr--;
        else if (ch === '}' && depth > 0) {
            depth--;
            if (depth === 0 && start >= 0) {
                const chunk = s.slice(start, i + 1);
                let o = null;
                try { o = parseLenientJson(chunk); } catch {
                    o = dropBrokenParts(chunk);
                    if (o) out.repaired++;
                }
                if (o && typeof o === 'object' && !Array.isArray(o)) out.push(o); else out.skipped++;
                start = -1;
            }
        }
    }
    return out;
}

/** An entry that will not parse: retry with one nested object/array (a sister extension's sheet, say) replaced by null, last one first. */
function dropBrokenParts(chunk) {
    const s = String(chunk);
    const parts = [];
    let depth = 0;
    let inStr = false;
    for (let i = 0; i < s.length; i++) {
        const ch = s[i];
        if (inStr) { if (ch === '\\') i++; else if (ch === '"') inStr = false; continue; }
        if (ch === '"') { inStr = true; continue; }
        if (ch === '{' || ch === '[') {
            if (depth === 1) { const end = matchBracket(s, i); if (end > i) { parts.push([i, end]); i = end; continue; } }
            depth++;
        } else if (ch === '}' || ch === ']') depth--;
    }
    for (const [a, b] of parts.reverse()) {
        try {
            const o = parseLenientJson(`${s.slice(0, a)}null${s.slice(b + 1)}`);
            if (o && typeof o === 'object' && !Array.isArray(o)) return o;
        } catch { /* try the next part */ }
    }
    return null;
}

export function parseLenientJson(raw) {
    let s = String(raw ?? '').trim();
    s = s.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/i, '').trim();
    if (!s) return [];
    const start = s.search(/[[{]/);
    if (start > 0) s = s.slice(start);
    const endArr = s.lastIndexOf(']');
    const endObj = s.lastIndexOf('}');
    const end = Math.max(endArr, endObj);
    if (end >= 0) s = s.slice(0, end + 1);
    s = s.replace(/[“”]/g, '"').replace(/[‘’]/g, '\'');
    return JSON.parse(escapeControlCharsInStrings(quoteBareWords(stripTrailingCommas(s))));
}

/**
 * Non-strict recursive-descent parser for messy LLM JSON output.
 * Handles: missing closing quotes on keys ({"something: something), unescaped inner quotes
 * (e.g. W++ profiles or dialogue), trailing/double commas ({"a":"b",},), missing commas,
 * single-quoted strings, invalid backslash escapes (\'), raw newlines/tabs, JS comments,
 * unquoted multi-word values, Python True/False/None, and truncated/unclosed endings.
 */
export function parseForgivingJson(raw) {
    let s = String(raw ?? '').replace(/<think(?:ing)?>[\s\S]*?<\/think(?:ing)?>/gi, '').trim();
    if (!s) throw new Error('Empty LLM response');

    // Prefer fenced JSON block when prose wraps the answer
    const fenceRe = /```(?:json)?\s*([\s\S]*?)```/gi;
    let bestFence = '';
    for (const m of s.matchAll(fenceRe)) {
        const body = m[1].trim();
        if (/[[{]/.test(body) && body.length > bestFence.length) bestFence = body;
    }
    if (bestFence) s = bestFence;

    // Fast path: if lenient JSON.parse already succeeds, return it directly
    try {
        const fast = parseLenientJson(s);
        if (fast && typeof fast === 'object') return fast;
    } catch { /* fall through to forgiving recursive-descent parser */ }

    s = s.replace(/[“”]/g, '"').replace(/[‘’]/g, '\'');
    const start = s.search(/[[{]/);
    if (start < 0) throw new Error('No JSON object or array found in LLM response');
    let i = start;
    const n = s.length;

    const skipWs = () => {
        while (i < n) {
            const ch = s[i];
            if (ch === ' ' || ch === '\t' || ch === '\r' || ch === '\n') { i++; continue; }
            if (ch === '/' && s[i + 1] === '/') { i += 2; while (i < n && s[i] !== '\n') i++; continue; }
            if (ch === '/' && s[i + 1] === '*') { i += 2; while (i < n && !(s[i] === '*' && s[i + 1] === '/')) i++; i = Math.min(n, i + 2); continue; }
            break;
        }
    };

    const skipWsAt = (pos) => {
        let p = pos;
        let sawNewline = false;
        while (p < n) {
            const ch = s[p];
            if (ch === '\n' || ch === '\r') { sawNewline = true; p++; continue; }
            if (ch === ' ' || ch === '\t') { p++; continue; }
            if (ch === '/' && s[p + 1] === '/') { p += 2; while (p < n && s[p] !== '\n') p++; continue; }
            if (ch === '/' && s[p + 1] === '*') { p += 2; while (p < n && !(s[p] === '*' && s[p + 1] === '/')) p++; p = Math.min(n, p + 2); continue; }
            break;
        }
        return { p, sawNewline };
    };

    /** True if position `p` starts a plausible object property key followed by `:` (or `=`). */
    const looksLikeKeyStart = (p) => {
        if (p >= n) return false;
        const ch = s[p];
        if (ch === '"' || ch === '\'') {
            let j = p + 1;
            while (j < n && s[j] !== ch && s[j] !== '\n' && s[j] !== '\r') {
                if (s[j] === '\\') j++;
                j++;
            }
            if (j < n && s[j] === ch) {
                const after = skipWsAt(j + 1).p;
                return s[after] === ':' || s[after] === '=';
            }
            // Also tolerate a missing closing quote on the next key: `"key: val`
            const colon = s.slice(p + 1, Math.min(n, p + 60)).match(/^[A-Za-z0-9_ -]{1,40}\s*:/);
            return !!colon;
        }
        if (/[A-Za-z_]/.test(ch)) {
            const m = s.slice(p, Math.min(n, p + 60)).match(/^[A-Za-z_][A-Za-z0-9_-]*\s*[:=]/);
            return !!m;
        }
        return false;
    };

    const looksLikeStringEnd = (pos, mode) => {
        const { p, sawNewline } = skipWsAt(pos);
        if (p >= n) return true;
        const next = s[p];
        if (mode === 'arrVal') {
            if (next === ',' || next === ']' || next === ':' || next === '=') return true;
            if (sawNewline && (next === '"' || next === '\'' || next === '{' || next === '[' || next === ']')) return true;
            return false;
        }
        // mode === 'objVal'
        if (next === '}') return true;
        if (next === ',') {
            const after = skipWsAt(p + 1).p;
            if (after >= n || s[after] === '}' || s[after] === ',') return true;
            return looksLikeKeyStart(after);
        }
        if (sawNewline && looksLikeKeyStart(p)) return true;
        return false;
    };

    const readString = (quote, mode = 'any') => {
        i++; // skip opening quote
        let out = '';
        while (i < n) {
            const ch = s[i];
            if (ch === '\\') {
                if (i + 1 >= n) { i++; break; }
                const esc = s[i + 1];
                if (esc === 'n') { out += '\n'; i += 2; continue; }
                if (esc === 'r') { out += '\r'; i += 2; continue; }
                if (esc === 't') { out += '\t'; i += 2; continue; }
                if (esc === 'b') { out += '\b'; i += 2; continue; }
                if (esc === 'f') { out += '\f'; i += 2; continue; }
                if (esc === 'u' && /^[0-9a-fA-F]{4}$/.test(s.slice(i + 2, i + 6))) {
                    out += String.fromCharCode(parseInt(s.slice(i + 2, i + 6), 16));
                    i += 6;
                    continue;
                }
                // Valid or invalid escape (\" \\ \/ \' \_ etc.): emit the escaped char literally
                out += esc;
                i += 2;
                continue;
            }
            if (mode === 'key' && ch === ':') {
                // Missing closing quote on key: {"something: value
                const restLine = s.slice(i + 1, s.indexOf('\n', i) >= 0 ? s.indexOf('\n', i) : n);
                const quoteBeforeColon = restLine.indexOf(quote);
                const hasLaterColon = quoteBeforeColon >= 0 && /^\s*[:=]/.test(restLine.slice(quoteBeforeColon + 1));
                if (!hasLaterColon) return out.trim(); // leave ':' for readObject
            }
            if (ch === quote) {
                if (mode === 'key' || mode === 'any' || looksLikeStringEnd(i + 1, mode)) {
                    i++;
                    return out;
                }
                // Unescaped inner quote inside string value
                out += ch;
                i++;
                continue;
            }
            out += ch;
            i++;
        }
        return out;
    };

    const readBareValue = () => {
        const startPos = i;
        while (i < n) {
            const ch = s[i];
            if (ch === ',' || ch === '}' || ch === ']' || ch === '\n' || ch === '\r') break;
            if (ch === '/' && (s[i + 1] === '/' || s[i + 1] === '*')) break;
            i++;
        }
        const rawVal = s.slice(startPos, i).trim();
        if (!rawVal) return '';
        if (rawVal === 'true' || rawVal === 'True') return true;
        if (rawVal === 'false' || rawVal === 'False') return false;
        if (rawVal === 'null' || rawVal === 'None' || rawVal === 'undefined') return null;
        if (/^-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?$/.test(rawVal)) return Number(rawVal);
        return rawVal;
    };

    const readValue = (mode = 'any') => {
        skipWs();
        if (i >= n) return null;
        const ch = s[i];
        if (ch === '{') return readObject();
        if (ch === '[') return readArray();
        if (ch === '"' || ch === '\'') return readString(ch, mode);
        if (ch === ',' || ch === '}' || ch === ']') return '';
        return readBareValue();
    };

    const readObject = () => {
        const obj = {};
        i++; // skip '{'
        while (i < n) {
            skipWs();
            while (i < n && s[i] === ',') { i++; skipWs(); } // skip stray/trailing commas
            if (i >= n) break;
            if (s[i] === '}') { i++; break; }
            if (s[i] === ']') { i++; break; } // mismatched closer
            const beforeKey = i;
            let key = '';
            if (s[i] === '"' || s[i] === '\'') {
                key = readString(s[i], 'key').trim();
            } else {
                const kStart = i;
                while (i < n && !/[:=,\}\]\r\n]/.test(s[i])) i++;
                key = s.slice(kStart, i).trim();
            }
            skipWs();
            if (i < n && (s[i] === ':' || s[i] === '=')) {
                i++;
                const val = readValue('objVal');
                if (key) obj[key] = val;
            } else {
                // No separator found: advance safely so we never loop forever
                if (i === beforeKey) i++;
                while (i < n && s[i] !== ',' && s[i] !== '}' && s[i] !== '\n') i++;
            }
            skipWs();
            if (i < n && s[i] === ',') i++;
        }
        return obj;
    };

    const readArray = () => {
        const arr = [];
        i++; // skip '['
        while (i < n) {
            skipWs();
            while (i < n && s[i] === ',') { i++; skipWs(); } // skip stray/trailing commas
            if (i >= n) break;
            if (s[i] === ']') { i++; break; }
            if (s[i] === '}') { i++; break; } // mismatched closer
            const before = i;
            const el = readValue('arrVal');
            skipWs();
            if (typeof el === 'string' && el && i < n && (s[i] === ':' || s[i] === '=')) {
                i++;
                const val = readValue('arrVal');
                arr.push({ [el]: val });
            } else {
                arr.push(el);
            }
            if (i === before) i++; // safety advance
            skipWs();
            if (i < n && s[i] === ',') i++;
        }
        return arr;
    };

    return readValue('any');
}

/** Escape raw control characters (newlines, tabs, etc.) inside JSON string literals so multi-line strings parse cleanly. */
export function escapeControlCharsInStrings(json) {
    const s = String(json ?? '');
    let out = '';
    let inStr = false;
    for (let i = 0; i < s.length; i++) {
        const ch = s[i];
        if (!inStr) {
            if (ch === '"') inStr = true;
            out += ch;
            continue;
        }
        if (ch === '\\') {
            out += ch + (s[i + 1] ?? '');
            i++;
            continue;
        }
        if (ch === '"') { inStr = false; out += ch; continue; }
        const code = ch.charCodeAt(0);
        if (code < 0x20) {
            if (ch === '\r') { out += s[i + 1] === '\n' ? (i++, '\\n') : '\\r'; }
            else if (ch === '\n') out += '\\n';
            else if (ch === '\t') out += '\\t';
            else out += `\\u${code.toString(16).padStart(4, '0')}`;
            continue;
        }
        out += ch;
    }
    return out;
}

/** Quote bare words outside strings: ["Melee", 11, A] → ["Melee", 11, "A"]. Numbers, true, false, null stay. */
export function quoteBareWords(json) {
    const s = String(json ?? '');
    const num = /-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/y;
    const word = /[A-Za-z_][A-Za-z0-9_-]*/y;
    let out = '';
    for (let i = 0; i < s.length; i++) {
        const ch = s[i];
        if (ch === '"') {
            let j = i + 1;
            while (j < s.length && s[j] !== '"') { if (s[j] === '\\') j++; j++; }
            out += s.slice(i, j + 1);
            i = j;
            continue;
        }
        if (/[-0-9.]/.test(ch)) {
            num.lastIndex = i;
            const m = num.exec(s);
            if (m) { out += m[0]; i += m[0].length - 1; } else out += ch;
            continue;
        }
        if (/[A-Za-z_]/.test(ch)) {
            word.lastIndex = i;
            const w = word.exec(s)[0];
            out += /^(true|false|null)$/.test(w) ? w : `"${w}"`;
            i += w.length - 1;
            continue;
        }
        out += ch;
    }
    return out;
}

/** Remove trailing commas before } or ] (models write them a lot); commas inside strings are left alone. */
export function stripTrailingCommas(json) {
    const s = String(json ?? '');
    let out = '';
    let inStr = false;
    for (let i = 0; i < s.length; i++) {
        const ch = s[i];
        if (inStr) {
            out += ch;
            if (ch === '\\') { out += s[i + 1] ?? ''; i++; } else if (ch === '"') inStr = false;
            continue;
        }
        if (ch === '"') { inStr = true; out += ch; continue; }
        if (ch === ',') {
            let j = i + 1;
            while (j < s.length && /\s/.test(s[j])) j++;
            if (s[j] === '}' || s[j] === ']') continue;
        }
        out += ch;
    }
    return out;
}

/** True when brackets from `open` are still open at the end of the text (cut off), not closed by a wrong bracket. */
export function runsToEnd(s, open) {
    const stack = [];
    let inStr = false;
    for (let i = open; i < s.length; i++) {
        const ch = s[i];
        if (inStr) { if (ch === '\\') i++; else if (ch === '"') inStr = false; continue; }
        if (ch === '"') { inStr = true; continue; }
        if (ch === '{' || ch === '[') stack.push(ch === '{' ? '}' : ']');
        else if (ch === '}' || ch === ']') {
            if (stack.pop() !== ch) return false;
            if (!stack.length) return false;
        }
    }
    return true;
}

/** Index of the bracket closing the one at `open`, or -1. Double-quoted strings are skipped. */
export function matchBracket(s, open) {
    const stack = [];
    let inStr = false;
    for (let i = open; i < s.length; i++) {
        const ch = s[i];
        if (inStr) { if (ch === '\\') i++; else if (ch === '"') inStr = false; continue; }
        if (ch === '"') { inStr = true; continue; }
        if (ch === '{' || ch === '[') stack.push(ch === '{' ? '}' : ']');
        else if (ch === '}' || ch === ']') {
            if (stack.pop() !== ch) return -1;
            if (!stack.length) return i;
        }
    }
    return -1;
}

/** End (exclusive) of the JSON value that starts at `i`: an object, array, string or bare word / number. -1 when it is not closed. */
function jsonValueEnd(s, i) {
    const ch = s[i];
    if (ch === '{' || ch === '[') { const close = matchBracket(s, i); return close < 0 ? -1 : close + 1; }
    if (ch === '"') {
        for (let j = i + 1; j < s.length; j++) {
            if (s[j] === '\\') { j++; continue; }
            if (s[j] === '"') return j + 1;
        }
        return -1;
    }
    const v = /^[^,}\]\r\n]*/.exec(s.slice(i))[0].trimEnd();
    return v ? i + v.length : -1;
}

/** The `{` of the object that holds the key at `at` as one of its own (top-level) keys, or -1. */
function parentObjectOf(s, at) {
    for (let b = s.lastIndexOf('{', at - 1); b >= 0; b = b > 0 ? s.lastIndexOf('{', b - 1) : -1) {
        let depth = 0;
        let inStr = false;
        let closed = false;
        for (let i = b; i < at; i++) {
            const ch = s[i];
            if (inStr) { if (ch === '\\') i++; else if (ch === '"') inStr = false; continue; }
            if (ch === '"') { inStr = true; continue; }
            if (ch === '{' || ch === '[') depth++;
            else if (ch === '}' || ch === ']') { depth--; if (depth <= 0) { closed = true; break; } }
        }
        if (!closed && !inStr && depth === 1) return b;
        if (!closed && !inStr && depth > 1) return -1; // the key sits deeper inside a nested object / array
    }
    return -1;
}

/**
 * Removes a code fence around position `at` when nothing but whitespace (and the fence's language tag, such as "json") is
 * left between its two ``` marks. Returns the new text.
 */
export function dropEmptyFenceAt(text, at) {
    const s = String(text ?? '');
    const before = s.slice(0, at);
    const after = s.slice(at);
    const fb = before.match(/(?:^|\n)[ \t]*```[\w-]*[ \t]*\s*$/);
    const fa = after.match(/^\s*```[ \t]*(?=\r?\n|$)/);
    if (!fb || !fa) return s;
    const keepNl = fb[0].startsWith('\n') ? '\n' : '';
    return before.slice(0, before.length - fb[0].length) + keepNl + after.slice(fa[0].length);
}

/** Removes every code fence that holds nothing but whitespace (```json + blank lines + ```). */
export function dropEmptyFences(text) {
    return String(text ?? '').replace(/(^|\n)[ \t]*```[\w-]*[ \t]*(?:\r?\n[ \t]*)*```[ \t]*(?=\r?\n|$)/g, '$1');
}

/**
 * Finds one top-level key of a JSON object written in a message (usually a ```json fenced block) and removes ONLY that
 * key and its value from the text. Other keys in the same object stay where they are. When the object is left empty it is
 * removed, and then its code fence too when nothing but whitespace / the language tag remains inside it.
 *
 *   ```json                                  ```json
 *   {                                        {
 *     "characters": [{"id": "lily"}],   →      "location": "Cafe"
 *     "location": "Cafe"                     }
 *   }                                        ```
 *   ```
 *
 * The key must be a top-level key of an object that is not itself a value of another key, or start its own line
 * (`"characters": [...]` without braces). Returns { found, raw, value, error, cleaned }: `raw` is the value's text,
 * `value` the parsed value (undefined when it is not valid JSON, `error` then says why), `cleaned` the text without the key.
 * When the value is not closed, `cleaned` is the text unchanged.
 */
export function extractJsonKey(text, key) {
    const src = String(text ?? '');
    const esc = String(key).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(`"${esc}"\\s*:\\s*`, 'g');
    let m;
    while ((m = re.exec(src)) !== null) {
        const keyAt = m.index;
        const valAt = keyAt + m[0].length;
        const parent = parentObjectOf(src, keyAt);
        if (parent >= 0) {
            const prev = src.slice(0, parent).match(/(\S)\s*$/)?.[1];
            if (prev === ':' || prev === '[') continue; // the object is a value inside other JSON
        } else {
            const lineStart = src.lastIndexOf('\n', keyAt - 1) + 1;
            const before = src.slice(lineStart, keyAt);
            if (!/^\s*$/.test(before) && !/,\s*$/.test(before)) continue;
        }
        const end = jsonValueEnd(src, valAt);
        if (end < 0) return { found: true, raw: src.slice(valAt), value: undefined, error: `unclosed value for "${key}"`, cleaned: src };
        const raw = src.slice(valAt, end);
        let value;
        let error = null;
        try {
            value = JSON.parse(escapeControlCharsInStrings(stripTrailingCommas(raw)));
        } catch (e) {
            try { value = parseForgivingJson(raw); } catch { error = e?.message || String(e); }
        }

        // Cut the key out, with one comma next to it, keeping the other keys' layout.
        let cutA = keyAt;
        let cutB = end;
        const lineStart = src.lastIndexOf('\n', keyAt - 1) + 1;
        const ownLine = /^[ \t]*$/.test(src.slice(lineStart, keyAt));
        const next = /^\s*,[ \t]*(\r?\n)?/.exec(src.slice(end));
        const prevComma = /,\s*$/.exec(src.slice(parent >= 0 ? parent + 1 : 0, keyAt));
        if (next) {
            cutB = end + next[0].length;
            if (ownLine && next[1]) cutA = lineStart;
        } else if (prevComma) {
            cutA = keyAt - prevComma[0].length;
        } else if (ownLine) {
            cutA = lineStart;
            const nl = /^[ \t]*\r?\n/.exec(src.slice(end));
            if (nl) cutB = end + nl[0].length;
        }
        let out = src.slice(0, cutA) + src.slice(cutB);
        let at = cutA;

        // An object with nothing left in it goes too, and then a fence with nothing left in it.
        if (parent >= 0) {
            const close = matchBracket(out, parent);
            if (close > parent && /^\s*$/.test(out.slice(parent + 1, close))) {
                out = out.slice(0, parent) + out.slice(close + 1);
                at = parent;
                out = dropEmptyFenceAt(out, at);
            }
        } else {
            out = dropEmptyFenceAt(out, at);
        }
        const cleaned = out.replace(/\n{3,}/g, '\n\n').trim();
        return { found: true, raw, value, error, cleaned };
    }
    return { found: false, raw: '', value: undefined, error: null, cleaned: src };
}
