// Builds the {{npcInstructions}} tracking prompt and the speaker-block reminder.

import { DEFAULT_USER_RULE, TRAIT_SAMPLES } from '../constants.js';
import { ctx, excludedNames, hasChat } from '../core/context.js';
import { extsWith, pipe } from '../core/extHooks.js';
import { fieldInstructions, fieldKey, identityFieldPrompts } from '../core/fields.js';
import { extensions } from '../core/runtime.js';
import { allTemplates } from '../core/libraries.js';
import { traitsOf } from '../core/lockedTraits.js';
import { settings } from '../core/settings.js';
import { isMainCast, knownNpcLine } from '../logic/cast.js';
import { resolveRef } from '../logic/matching.js';
import { SLOTS } from '../logic/slots.js';
import { normalize } from '../logic/text.js';
import { promptUser, userInScene } from '../scene/persona.js';
import { promptScene } from '../scene/roster.js';

function extInstructions(excludeExtIds = []) {
    const skip = new Set((excludeExtIds || []).map(x => String(x || '').toLowerCase()));
    const out = [];
    for (const ext of extsWith('instructions')) {
        if (skip.has(String(ext.id || '').toLowerCase())) continue;
        try { const t = ext.instructions({ autoCreate: settings().autoCreate }); if (t) out.push(String(t)); } catch (e) { console.warn(e); }
    }
    return out;
}

/**
 * Tracking rules for updating an existing NPC instance (posture, state, feelings, clothing/wardrobe, custom fields,
 * and every installed sister extension such as Relationships/Wardrobe/RPG), excluding `excludeExtIds`.
 */
export function buildTrackingRules({ excludeExtIds = [] } = {}) {
    const s = settings();
    if (!hasChat()) return '';
    const c = ctx();
    const parts = [
        `Values:\n- "posture" is one of: ${s.postures.join(', ')}\n- "state" is one of: ${s.states.join(', ')}\n- "feelings" is the character's private thoughts right now, 1-2 sentences.`,
        s.trackOutfits ? s.outfitRules : '',
        fieldInstructions(),
        ...extInstructions(excludeExtIds),
    ].filter(Boolean).join('\n');
    const text = parts
        .replaceAll('[[CONDITIONS]]', s.conditions.join(', '))
        .replaceAll('[[SLOTS]]', SLOTS.map(x => x.key).join(', '))
        .replaceAll('[[USER]]', c.name1 || 'the user')
        .replaceAll('[[CHAR]]', c.name2 || 'the main character')
        .replaceAll('[[POSTURES]]', s.postures.join(', '))
        .replaceAll('[[STATES]]', s.states.join(', '));
    return extPlaceholders(text).trim();
}

export function buildInstructionText() {
    const s = settings();
    if (!s.enabled || !hasChat()) return '';
    const c = ctx();
    const baseKeys = s.traitKeys.length ? s.traitKeys : ['race', 'age', 'gender', 'role'];
    // Identity fields from sister extensions (API 12) are asked for like the Identity keys, under their prompt name.
    const keys = [...baseKeys, ...identityFieldPrompts().filter(k => !baseKeys.some(b => fieldKey(b) === fieldKey(k)))];
    // Known NPCs: only this chat's main cast (see logic/cast.js), by id, name and role. Support characters and library
    // templates are never listed: the LLM brings in whoever it needs and the tracker matches the name (see findLookups).
    // Details of an NPC are sent only through {{npcScene}}: in the scene, or out of it while named in the last messages.
    const scene = promptScene();
    const trackUser = s.trackUser && userInScene(promptUser());
    const byName = (a, b) => String(a.name).localeCompare(String(b.name));
    const libLines = Object.values(scene.instances).filter(isMainCast).sort(byName).map(t => knownNpcLine(t, traitsOf(t, 'instance')?.role));
    const hasNamePool = !!s.useNamePool && ((s.boyNames?.length > 0) || (s.girlNames?.length > 0));
    const nameRule = hasNamePool
        ? 'NAMING RULE (mandatory): NEVER invent a personal name for a new character. Always use "to_be_allocated" (or "to_be_allocated_2", "to_be_allocated_3") as BOTH their "id" AND their "name" in <npcs>, AND wherever they are named in your reply text; a real gender-matched name is injected automatically afterwards. '
        : '';
    let rawInstr = String(s.instructions || '');
    if (hasNamePool && !rawInstr.includes('[[NAME_RULE]]')) {
        const injected = rawInstr.replace(/(\[\[SPEAKER_RULE\]\]|Example:)/, `${nameRule}\n$1`);
        rawInstr = injected !== rawInstr ? injected : `${rawInstr}\n${nameRule}`;
    }
    let text = rawInstr
        .replaceAll('[[NAME_RULE]]', nameRule)
        .replaceAll('[[SPEAKER_RULE]]', s.enabled && s.speakerPortraits ? s.speakerRule : '')
        .replaceAll('[[OUTFIT_RULES]]', [s.trackOutfits ? s.outfitRules : '', trackUser ? DEFAULT_USER_RULE : '', fieldInstructions(), ...extInstructions()].filter(Boolean).join('\n'))
        .replaceAll('[[USER_EXAMPLE]]', trackUser ? `,\n  {"id": "user", "posture": "${s.postures[1] ?? s.postures[0] ?? 'Sitting'}"}` : '')
        .replaceAll('[[MAX_NEW]]', String(Number(s.maxNewPerReply) > 0 ? Number(s.maxNewPerReply) : 2))
        .replaceAll('[[CONDITIONS]]', s.conditions.join(', '))
        .replaceAll('[[SLOTS]]', SLOTS.map(x => x.key).join(', '))
        .replaceAll('[[EXCLUDE]]', excludedNames().join(' and ') || 'the user')
        .replaceAll('[[USER]]', c.name1 || 'the user')
        .replaceAll('[[CHAR]]', c.name2 || 'the main character')
        .replaceAll('[[POSTURES]]', s.postures.join(', '))
        .replaceAll('[[STATES]]', s.states.join(', '))
        .replaceAll('[[TRAIT_KEYS]]', keys.join(', '))
        .replaceAll('[[TRAIT_EXAMPLE]]', keys.map(k => `"${k}": ${JSON.stringify(TRAIT_SAMPLES[normalize(k)] ?? 'unknown')}`).join(', '))
        .replaceAll('[[LIBRARY]]', libLines.length ? libLines.join('\n') : '(none yet)');
    if (hasNamePool) {
        text = text.replace(/"id":\s*"to_be_allocated",\s*"name":\s*"Mara"/g, '"id": "to_be_allocated", "name": "to_be_allocated"');
    }
    // Sister extensions: their own [[PLACEHOLDERS]], then transformInstructions. Without any, the text is unchanged.
    return String(pipe('transformInstructions', extPlaceholders(text), { autoCreate: s.autoCreate }) ?? '');
}

/** Fill [[KEY]] placeholders that sister extensions define (def.placeholders = { KEY: () => string }). */
function extPlaceholders(text) {
    let out = text;
    for (const ext of extensions.values()) {
        const ph = ext?.placeholders;
        if (!ph || typeof ph !== 'object') continue;
        for (const [key, fn] of Object.entries(ph)) {
            const tag = `[[${key}]]`;
            if (!out.includes(tag)) continue;
            let v = '';
            try { v = typeof fn === 'function' ? fn() : fn; } catch (e) { console.warn(`[NPC Book] extension ${ext.id} placeholder ${key} failed`, e); }
            out = out.replaceAll(tag, String(v ?? ''));
        }
    }
    return out;
}

/** Ids of the characters the next reply may voice: the scene, plus the main character when it is tracked. */
function speakerIds() {
    const c = ctx();
    const scene = promptScene();
    const ids = [...scene.active];
    if (settings().trackChar && c.characterId !== undefined && !c.groupId && c.name2) {
        const id = resolveRef(c.name2, scene.instances) ?? resolveRef(c.name2, allTemplates());
        if (id && !ids.includes(id)) ids.unshift(id);
    }
    return ids;
}

export function buildSpeakerReminder() {
    const s = settings();
    const text = String(s.speakerReminder || '').trim();
    if (!s.enabled || !s.speakerPortraits || !text || !hasChat()) return '';
    const ids = speakerIds();
    if (!ids.length) return '';
    let out = text.replaceAll('[[IDS]]', ids.join(', '));
    if (s.useNamePool && ((s.boyNames?.length > 0) || (s.girlNames?.length > 0))) {
        out += ' [For any new character, do NOT invent a name — use "to_be_allocated" as both id and name.]';
    }
    return out;
}
