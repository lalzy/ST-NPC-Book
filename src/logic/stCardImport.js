// NPC Book — pure logic (no DOM / no SillyTavern imports). Testable in Node.
// Importing a SillyTavern character card into an NPC Book draft card (prompt builder + LLM answer parser).

import { DEFAULT_ST_IMPORT_PROMPT } from '../constants.js';
import { parseForgivingJson } from './json.js';
import { applyClothing } from './outfit.js';
import { defaultPronouns } from './profile.js';
import { SLOTS } from './slots.js';
import { normalize } from './text.js';
import { traitValue } from './traitValue.js';

/** Read the relevant text fields from a SillyTavern character object (V1 top-level or V2 char.data). */
export function extractStCardText(char) {
    if (!char || typeof char !== 'object') return { name: '', description: '', personality: '', scenario: '', mesExample: '', avatar: '' };
    const d = char.data && typeof char.data === 'object' ? char.data : {};
    const str = (a, b) => String(a || b || '').trim();
    return {
        name: str(char.name, d.name),
        description: str(char.description, d.description),
        personality: str(char.personality, d.personality),
        scenario: str(char.scenario, d.scenario),
        mesExample: str(char.mes_example, d.mes_example),
        avatar: String(char.avatar || '').trim(),
    };
}

/**
 * Build the { systemPrompt, prompt } sent to the LLM to convert a SillyTavern card into an NPC Book card.
 * Uses `promptTemplate` (the user-configurable setting, defaulting to DEFAULT_ST_IMPORT_PROMPT) and fills
 * [[TRAIT_KEYS]], [[SLOTS]], [[CONDITIONS]], [[JSON_SHAPE]], and [[CARD]].
 */
export function buildStImportPrompt(card, { traitKeys = ['race', 'age', 'gender', 'role'], conditions = ['Worn'], promptTemplate = DEFAULT_ST_IMPORT_PROMPT } = {}) {
    const c = extractStCardText(card);
    const keys = traitKeys.length ? traitKeys : ['race', 'age', 'gender', 'role'];
    const slotList = SLOTS.map(s => `${s.key} (${s.label})`).join(', ');
    const shape = {
        name: c.name || 'Character Name',
        description: 'One short summary sentence for the library list.',
        traits: Object.fromEntries(keys.map(k => [k, ''])),
        height: '',
        pronouns: '',
        sexuality: '',
        sexual_experience: '',
        outfit: [{ name: 'Item name', slots: ['upper_outer'] }],
        dialogue: [{ kind: 'always', value: '', text: 'Example line.' }],
        details: 'Character details with only moved fields stripped out (preserve source format/facts).',
    };

    const source = [];
    if (c.name) source.push(`Name: ${c.name}`);
    if (c.description) source.push(`Description:\n${c.description}`);
    if (c.personality) source.push(`Personality:\n${c.personality}`);
    if (c.mesExample) source.push(`Example Dialogue:\n${c.mesExample}`);
    if (c.scenario) source.push(`Scenario (context only — do not copy scene plot into details unless it is permanent character background):\n${c.scenario}`);
    const cardText = source.join('\n\n') || '(empty)';
    const shapeJson = JSON.stringify(shape, null, 2);

    const tpl = String(promptTemplate || '').trim() || DEFAULT_ST_IMPORT_PROMPT;
    const hasCard = tpl.includes('[[CARD]]');
    const hasShape = tpl.includes('[[JSON_SHAPE]]');
    let prompt = tpl
        .replaceAll('[[TRAIT_KEYS]]', keys.join(', '))
        .replaceAll('[[SLOTS]]', slotList)
        .replaceAll('[[CONDITIONS]]', (conditions || ['Worn']).join(', '))
        .replaceAll('[[JSON_SHAPE]]', shapeJson)
        .replaceAll('[[CARD]]', cardText);

    if (!hasCard) prompt += `\n\nSOURCE SILLYTAVERN CARD:\n${cardText}`;
    if (!hasShape) prompt += `\n\nAnswer with ONLY one valid JSON object matching this shape:\n${shapeJson}`;

    return { systemPrompt: 'Answer with one valid JSON object and nothing else.', prompt };
}

/** Parse the LLM's raw response text into a JSON object (stripping <think> blocks). */
export function parseStImportJson(rawText) {
    const cleaned = String(rawText ?? '').replace(/<think(?:ing)?>[\s\S]*?<\/think(?:ing)?>/gi, '');
    const json = parseForgivingJson(cleaned);
    if (!json || typeof json !== 'object' || Array.isArray(json)) throw new Error('LLM answer was not a JSON object');
    return json;
}

/** Normalize LLM dialogue entries to NPC Book's [{ kind, value, text }] format. */
function normalizeDialogue(raw) {
    if (!Array.isArray(raw)) return [];
    const kinds = new Set(['always', 'mood', 'situation']);
    const out = [];
    for (const d of raw) {
        if (typeof d === 'string' && d.trim()) { out.push({ kind: 'always', value: '', text: d.trim() }); continue; }
        if (!d || typeof d !== 'object') continue;
        const text = String(d.text ?? d.line ?? '').trim();
        if (!text) continue;
        const k = String(d.kind ?? 'always').trim().toLowerCase();
        out.push({ kind: kinds.has(k) ? k : 'always', value: String(d.value ?? '').trim(), text });
    }
    return out;
}

/**
 * Parse the LLM's raw text answer (or pre-parsed JSON object) into a clean NPC Book draft card
 * ready for the Library editor. Validates outfit items against NPC Book's slot system via applyClothing.
 */
export function parseStImportResult(rawTextOrJson, card, { traitKeys = ['race', 'age', 'gender', 'role'], conditions = ['Worn'] } = {}) {
    const json = typeof rawTextOrJson === 'string' ? parseStImportJson(rawTextOrJson) : rawTextOrJson;
    if (!json || typeof json !== 'object' || Array.isArray(json)) throw new Error('LLM answer was not a JSON object');

    const src = extractStCardText(card);
    const keys = traitKeys.length ? traitKeys : ['race', 'age', 'gender', 'role'];
    const rawTraits = (json.traits && typeof json.traits === 'object' && !Array.isArray(json.traits))
        ? json.traits
        : (json.identity && typeof json.identity === 'object' && !Array.isArray(json.identity) ? json.identity : {});

    const traits = {};
    for (const k of keys) {
        const nk = normalize(k);
        const fromTraits = Object.entries(rawTraits).find(([tk]) => normalize(tk) === nk)?.[1];
        const fromTop = Object.entries(json).find(([tk, v]) => normalize(tk) === nk && typeof v !== 'object')?.[1];
        const val = traitValue(k, fromTraits ?? fromTop);
        if (val) traits[k] = val;
    }

    const str = (...ks) => {
        for (const k of ks) {
            const v = json[k];
            if (v !== undefined && v !== null && typeof v !== 'object' && String(v).trim()) return String(v).trim();
        }
        return '';
    };

    const rawOutfit = json.outfit ?? json.clothing ?? json.clothes ?? [];
    const outfitResult = Array.isArray(rawOutfit) || (rawOutfit && typeof rawOutfit === 'object') || typeof rawOutfit === 'string'
        ? applyClothing([], rawOutfit, { conditions })
        : { outfit: [] };

    const pronouns = str('pronouns') || defaultPronouns(traits.gender);
    return {
        name: str('name') || src.name,
        description: str('description'),
        details: str('details'),
        traits,
        height: str('height'),
        pronouns,
        sexuality: str('sexuality'),
        sexualExperience: str('sexual_experience', 'sexualExperience'),
        outfit: outfitResult.outfit,
        dialogue: normalizeDialogue(json.dialogue),
    };
}

/** Direct (non-LLM) fallback conversion of a SillyTavern card into an NPC Book draft card. */
export function rawStCardToDraft(card) {
    const c = extractStCardText(card);
    const parts = [c.description, c.personality].filter(Boolean);
    return {
        name: c.name,
        description: '',
        details: parts.join('\n\n'),
        traits: {},
        height: '',
        pronouns: '',
        sexuality: '',
        sexualExperience: '',
        outfit: [],
        dialogue: [],
    };
}
