// Files kept on the SillyTavern server for sister extensions (API 36), as NPC Book keeps portraits: any file (e.g. TTS
// audio) under the user's files folder, uploaded from the browser and deleted again by its path.

import { ctx } from '../core/context.js';
import { slugify } from '../logic/text.js';

/**
 * The body SillyTavern's /api/files/upload takes: the file saved as <name>_<time>.<ext> under the user's files.
 * `base64`: the file's bytes, base64 encoded. The name is reduced to the characters SillyTavern accepts.
 */
export function fileUploadBody(base64, name, ext, time = Date.now()) {
    const e = String(ext ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
    if (!e) throw new Error('file extension required');
    return { name: `${slugify(name)}_${time}.${e}`, data: String(base64) };
}

/** A Blob's bytes, base64 encoded. */
export async function blobToBase64(blob) {
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return btoa(bin);
}

/** The served path SillyTavern answers with, always starting with "/" ("/user/files/…"). */
const served = (p) => { const s = String(p || '').replace(/\\/g, '/'); return s.startsWith('/') ? s : `/${s}`; };

/** Upload a file (a Blob) to the server; resolves with its served path ("/user/files/<name>_<time>.<ext>"). */
export async function uploadFile(blob, name, ext) {
    const res = await fetch('/api/files/upload', {
        method: 'POST',
        headers: ctx().getRequestHeaders(),
        body: JSON.stringify(fileUploadBody(await blobToBase64(blob), name, ext)),
    });
    if (!res.ok) throw new Error(`upload ${res.status}`);
    return served((await res.json()).path);
}

/** Delete a file uploaded with uploadFile, by its served path. A file that is already gone counts as deleted. */
export async function deleteFile(path) {
    const res = await fetch('/api/files/delete', {
        method: 'POST',
        headers: ctx().getRequestHeaders(),
        body: JSON.stringify({ path: String(path).replace(/^\/+/, '') }),
    });
    if (!res.ok && res.status !== 404) throw new Error(`delete ${res.status}`);
}
