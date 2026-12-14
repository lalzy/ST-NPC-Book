// Pure helpers for SillyTavern gallery folder discovery and image URLs. Testable in Node.

/** Normalize a gallery folder path (forward slashes, no leading/trailing slashes). */
export function normalizeFolderPath(folder) {
    return String(folder ?? '').replace(/\\/g, '/').replace(/^\/+|\/+$/g, '').trim();
}

/** Extract a clean, deduplicated, sorted list of folder paths from /api/images/folders output. */
export function normalizeFolderList(raw) {
    const arr = Array.isArray(raw) ? raw : (Array.isArray(raw?.folders) ? raw.folders : []);
    const seen = new Set();
    const out = [];
    for (const item of arr) {
        const name = typeof item === 'string' ? item : (item?.name ?? item?.path ?? '');
        const clean = normalizeFolderPath(name);
        if (!clean || seen.has(clean)) continue;
        seen.add(clean);
        out.push(clean);
    }
    return out.sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }));
}

/** Encode each segment of a slash-separated path without encoding the slashes themselves. */
function encodeSegments(path) {
    return String(path).split('/').filter(Boolean).map(encodeURIComponent).join('/');
}

/** Build a safe browser URL for an image returned by /api/images/list for `folder`. */
export function galleryImageUrl(folder, file) {
    const f = String(file ?? '').replace(/\\/g, '/').trim();
    if (!f) return '';
    if (/^(?:https?:|data:|blob:)/i.test(f)) return f;
    if (/^\/?(?:user\/images|characters|User Avatars)\//i.test(f)) {
        const clean = f.replace(/^\/+/, '');
        return `/${encodeSegments(clean)}`;
    }
    const dir = normalizeFolderPath(folder);
    const filePart = encodeSegments(f.replace(/^\/+/, ''));
    return dir ? `/user/images/${encodeSegments(dir)}/${filePart}` : `/user/images/${filePart}`;
}

/** Human-readable filename label from a gallery list entry. */
export function galleryFileLabel(file) {
    const f = String(file ?? '').replace(/\\/g, '/').trim();
    const parts = f.split('/').filter(Boolean);
    return parts.length ? parts[parts.length - 1] : f;
}

/** Fallback candidate folder names to probe if /api/images/folders is unavailable on older ST builds. */
export function candidateGalleryFolders(characters = [], currentCharId = null) {
    const seen = new Set();
    const out = [];
    const add = (name) => {
        const clean = normalizeFolderPath(name);
        if (!clean || seen.has(clean)) return;
        seen.add(clean);
        out.push(clean);
    };
    const cur = currentCharId !== null && currentCharId !== undefined ? characters?.[currentCharId] : null;
    if (cur?.name) add(cur.name);
    add('npc-book');
    for (const ch of Array.isArray(characters) ? characters : []) {
        if (ch?.name) add(ch.name);
    }
    return out;
}
