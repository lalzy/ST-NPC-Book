// NPC Book — pure logic (no DOM / no SillyTavern imports). Testable in Node.
// Chat scene model: instances owned by the chat, and the list of which ones are active.
//
//   Template  = NPC Library card: a blueprint, only read when a chat first needs that NPC.
//   Instance  = the chat's own full copy of a template (card fields, ext data + live state incl. outfit). Drifts freely.
//               It remembers a fingerprint of the template's card fields (templateSync), so a later change to the
//               template can be shown and pulled in on request (syncFromTemplate). Nothing is pulled in by itself.
//   Active    = ids of the instances in the scene right now (what is sent to the LLM). Holds no data.
//   Temporary = an instance made straight from a JSON definition (addTemporary), with no card in any library. It lives
//               only in this chat (temporary: true; instanceOf is its own id, which no card has).
//
// Scene shape: { instances: { [id]: Instance }, active: [id] }

import { cardFromJson } from './cardJson.js';
import { startingOutfit } from './outfit.js';
import { traitValue } from './traitValue.js';

/**
 * Template-only fields, not copied into an instance: library bookkeeping, and the starting outfit
 * (it becomes the instance's current outfit once; after that the instance only has what it wears now).
 */
export const TEMPLATE_ONLY_KEYS = ['folder', 'auto', 'created', 'updated'];

export function emptyScene() { return { instances: {}, active: [] }; }

/** True when a value is a scene object. */
export function isScene(x) { return !!x && typeof x === 'object' && !Array.isArray(x) && x.instances && typeof x.instances === 'object' && Array.isArray(x.active); }

/** Any stored scene value → scene (anything else: an empty scene). */
export function toScene(x) {
    return isScene(x) ? x : emptyScene();
}

export function cloneScene(x) { return JSON.parse(JSON.stringify(toScene(x))); }

/** Active instances in scene order (missing ids are skipped). */
export function activeInstances(scene) {
    const sc = toScene(scene);
    return sc.active.map(id => sc.instances[id]).filter(Boolean);
}

/**
 * A new instance: a 1:1 copy of the template at this moment, plus the starting live state.
 * onCreate(instance, template), if given, may adjust it (sister extensions set up their per-chat data there).
 */
export function instanceFromTemplate(template, { postures = [], states = [], onCreate = null } = {}) {
    const card = JSON.parse(JSON.stringify(template));
    for (const k of TEMPLATE_ONLY_KEYS) delete card[k];
    const outfit = startingOutfit(template);
    const inst = {
        ...card,
        instanceOf: template.id,
        posture: postures[0] ?? '',
        state: states[0] ?? '',
        feelings: '',
        outfit,
        dressed: outfit.length > 0 || !!template.dressed,
        templateSync: templateFingerprints(template),
    };
    if (typeof onCreate === 'function') onCreate(inst, template);
    return inst;
}

/**
 * Make sure the scene has an instance for `id` (the chat's own first, else a new one from the template) and that it is active.
 * Mutates the scene. Returns the instance, or null when there is neither an instance nor a template.
 */
export function attachInstance(scene, id, library, opts) {
    let inst = scene.instances[id];
    if (!inst) {
        const t = (library || {})[id];
        if (!t) return null;
        inst = instanceFromTemplate(t, opts);
        scene.instances[id] = inst;
    }
    if (!scene.active.includes(id)) scene.active.push(id);
    return inst;
}

/** A definition with its top-level Identity keys ("gender": "male", "role": "guard") moved into its traits. */
function traitsLifted(def, traitKeys) {
    if (!def || typeof def !== 'object' || Array.isArray(def)) return def;
    const keys = new Set((traitKeys || []).map(k => String(k).toLowerCase()));
    const out = { ...def, traits: { ...(def.traits || {}) } };
    for (const [k, v] of Object.entries(def)) {
        if (!keys.has(k.toLowerCase()) || typeof v === 'object') continue;
        out.traits[k.toLowerCase()] = traitValue(k, v);
        delete out[k];
    }
    return out;
}

/**
 * A temporary character: a new instance made from a JSON card definition (see cardFromJson: it needs a `name`), put in
 * the scene (unless active: false) and never stored as a card. Its id is the definition's id, or made from the name,
 * kept free of every card (isTaken) and of this scene's instances. cast: 'main' / 'support' (see cast.js; none is
 * support). traitKeys: Identity keys that may also be written at the top level of the definition ("role": "guard").
 * Other options as for instanceFromTemplate.
 * Mutates the scene. Returns { instance, renamed } (renamed: the asked-for id was taken), or null without a name.
 */
export function addTemporary(scene, def, { isTaken = () => false, active = true, cast = null, traitKeys = [], ...opts } = {}) {
    const made = cardFromJson(traitsLifted(def, traitKeys), x => !!isTaken(x) || !!scene.instances[x]);
    if (!made) return null;
    const inst = instanceFromTemplate(made.card, opts);
    inst.temporary = true;
    if (cast) inst.cast = cast;
    scene.instances[inst.id] = inst;
    if (active && !scene.active.includes(inst.id)) scene.active.push(inst.id);
    return { instance: inst, renamed: made.renamed };
}

/** Instance-only fields, not copied into a card: the link to its template, live state, and what only matters in this story. */
export const INSTANCE_ONLY_KEYS = ['instanceOf', 'templateSync', 'temporary', 'posture', 'state', 'feelings', 'dressed', 'dead', 'cast'];

/** The other way round from instanceFromTemplate: a card made from an instance as it is now (what it wears is the starting outfit). */
export function templateFromInstance(inst, { id = inst.id, folder = '' } = {}) {
    const card = JSON.parse(JSON.stringify(inst));
    for (const k of INSTANCE_ONLY_KEYS) delete card[k];
    return { ...card, id, folder, created: Date.now() };
}

/** Templates that this scene has not instanced yet (the only templates a chat may still draw from). */
export function unusedTemplates(scene, library) {
    const sc = toScene(scene);
    return Object.fromEntries(Object.entries(library || {}).filter(([id]) => !sc.instances[id]));
}

/* ---------- Template changes and sync ---------- */

/**
 * Card fields an instance can pull from its template, in groups (what the sync dialog lists).
 * Each sister extension's data on the card (template.ext[id], e.g. a wardrobe) is one more group, keyed `ext:<id>`.
 * Live state (posture, state, feelings, current outfit, dead) is never part of a sync.
 */
export const SYNC_GROUPS = [
    { key: 'name', label: 'Name', fields: ['name'] },
    { key: 'portrait', label: 'Portrait', fields: ['portrait'] },
    { key: 'color', label: 'Dialogue color', fields: ['color'] },
    { key: 'description', label: 'Description', fields: ['description'] },
    { key: 'details', label: 'Details', fields: ['details'] },
    { key: 'dialogue', label: 'Dialogue examples', fields: ['dialogue'] },
    { key: 'traits', label: 'Identity', fields: ['traits'] },
    { key: 'profile', label: 'Profile (height, pronouns, sexuality, experience)', fields: ['height', 'pronouns', 'sexuality', 'sexualExperience'] },
];

/**
 * What a sync compares: its fixed groups, and whether each sister extension's data (ext:<id>) is a group too.
 * NPC_SYNC: an NPC instance and its template card. PERSONA_SYNC: the chat's user and the persona (its template),
 * for who the persona is (gender, sexuality, sexual experience).
 */
export const NPC_SYNC = { groups: SYNC_GROUPS, ext: true };
export const PERSONA_IDENTITY_FIELDS = ['gender', 'sexuality', 'sexualExperience'];
export const PERSONA_SYNC = { groups: [{ key: 'identity', label: 'Identity (gender, sexuality, experience)', fields: PERSONA_IDENTITY_FIELDS }], ext: false };

/** Empty values ('' / [] / {} / null / missing) count as the same thing. */
function norm(v) {
    if (v === undefined || v === null || v === '') return null;
    if (Array.isArray(v)) return v.length ? v : null;
    if (typeof v === 'object') {
        const keys = Object.keys(v).sort();
        if (!keys.length) return null;
        const out = {};
        for (const k of keys) out[k] = v[k];
        return out;
    }
    return v;
}

/** Short FNV-1a hash of a value (stable key order at the top level). */
function hashOf(v) {
    const str = JSON.stringify(norm(v));
    let h = 0x811c9dc5;
    for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193); }
    return (h >>> 0).toString(36);
}

/** The value of one sync group on a card or instance. */
function groupValue(card, key, schema) {
    if (key.startsWith('ext:')) return schema.ext ? card?.ext?.[key.slice(4)] : undefined;
    const g = schema.groups.find(x => x.key === key);
    if (!g) return undefined;
    if (g.fields.length === 1) return card?.[g.fields[0]];
    return Object.fromEntries(g.fields.map(f => [f, norm(card?.[f])]));
}

/** Every sync group key that applies to this template (fixed groups + one per extension data entry when the schema has them). */
export function syncKeys(template, schema = NPC_SYNC) {
    return [...schema.groups.map(g => g.key), ...(schema.ext ? Object.keys(template?.ext || {}).map(id => `ext:${id}`) : [])];
}

/** { groupKey: hash } of a template's card fields, as an instance stores it (templateSync). */
export function templateFingerprints(template, schema = NPC_SYNC) {
    return Object.fromEntries(syncKeys(template, schema).map(k => [k, hashOf(groupValue(template, k, schema))]));
}

/**
 * Sync groups where the template changed since the instance was made or last synced.
 * A group missing from the fingerprint was empty on the template then.
 */
export function templateChanges(inst, template, schema = NPC_SYNC) {
    if (!inst || !template) return [];
    const seen = inst.templateSync || {};
    const keys = new Set([...syncKeys(template, schema), ...(schema.ext ? Object.keys(seen).filter(k => k.startsWith('ext:')) : [])]);
    const out = [];
    for (const k of keys) {
        const now = hashOf(groupValue(template, k, schema));
        const before = seen[k] ?? hashOf(undefined);
        if (now !== before) out.push(k);
    }
    return out;
}

/** Copy sync groups from one card / instance to another (mutates `to`): a group the source does not have is removed. */
function copyGroups(from, to, keys, schema) {
    for (const k of keys || []) {
        if (k.startsWith('ext:')) {
            if (!schema.ext) continue;
            const id = k.slice(4);
            const v = from.ext?.[id];
            to.ext = { ...(to.ext || {}) };
            if (v === undefined) delete to.ext[id]; else to.ext[id] = JSON.parse(JSON.stringify(v));
            continue;
        }
        const g = schema.groups.find(x => x.key === k);
        if (!g) continue;
        for (const f of g.fields) {
            if (from[f] === undefined) delete to[f];
            else to[f] = JSON.parse(JSON.stringify(from[f]));
        }
    }
}

/** Sync groups where the instance's own card differs from the template now (what a push would overwrite). */
export function cardDifferences(inst, template, schema = NPC_SYNC) {
    if (!inst || !template) return [];
    return [...new Set([...syncKeys(template, schema), ...syncKeys(inst, schema)])]
        .filter(k => hashOf(groupValue(inst, k, schema)) !== hashOf(groupValue(template, k, schema)));
}

/**
 * The other way round from syncFromTemplate: push the chosen groups from the instance onto its template (mutates both).
 * The template's other fields and its starting outfit are kept; the pushed groups count as seen on the instance.
 */
export function syncToTemplate(template, inst, keys, schema = NPC_SYNC) {
    if (!inst || !template) return template;
    copyGroups(inst, template, keys, schema);
    template.updated = Date.now();
    const fp = templateFingerprints(template, schema);
    inst.templateSync = { ...(inst.templateSync || {}) };
    for (const k of keys || []) if (fp[k] !== undefined) inst.templateSync[k] = fp[k]; else delete inst.templateSync[k];
    return template;
}

/**
 * Pull the chosen groups from the template into the instance (mutates it). Other fields and live state are kept.
 * Every group in `reviewed` (default: the chosen ones) is marked as seen, so it stops showing as changed.
 */
export function syncFromTemplate(inst, template, keys, reviewed = keys, schema = NPC_SYNC) {
    if (!inst || !template) return inst;
    copyGroups(template, inst, keys, schema);
    const fp = templateFingerprints(template, schema);
    const sync = { ...(inst.templateSync || {}) };
    for (const k of new Set([...(keys || []), ...(reviewed || [])])) {
        if (fp[k] !== undefined) sync[k] = fp[k]; else delete sync[k];
    }
    inst.templateSync = sync;
    return inst;
}

/* ---------- The persona as the user's template ---------- */

/** Who a persona or the chat's user is: { gender, sexuality, sexualExperience }, '' when not filled. */
export function identityOf(card) {
    return Object.fromEntries(PERSONA_IDENTITY_FIELDS.map(f => [f, String(card?.[f] ?? '').trim()]));
}

/** The identity a chat's user starts with: a copy of the persona's, with the fingerprint a later persona change is compared to. */
export function userIdentityFromPersona(persona) {
    return { ...identityOf(persona), templateSync: templateFingerprints(persona, PERSONA_SYNC) };
}
