// Static configuration: module ids, injection keys, default prompt texts, palette and default settings.

import { SLOTS } from './logic/slots.js';
import { SPEAKER_CLOSE, speakerOpen } from './logic/speakerTag.js';

export const MODULE = 'npc_book';
export const EXT_FOLDER = new URL('../', import.meta.url).pathname // extension root (this file is in src/);
export const PM_SCENE_ID = 'npcbook_scene';
export const PM_INSTR_ID = 'npcbook_instructions';
export const INJECT_SCENE_KEY = 'npcbook_scene';
export const INJECT_INSTR_KEY = 'npcbook_instructions';
export const INJECT_REMIND_KEY = 'npcbook_speaker_reminder';

export const DEFAULT_INSTRUCTIONS = `
<npc_tracking_switch state=enabled>
Write your reply as usual. Then, at the very end, add one <npcs> block that records what CHANGED in the scene during your reply. Do not explain or plan the block; just write it.

Put in the block:
- A character already in the scene whose posture, state, feelings or clothing changed in your reply: their "id" and only the fields that changed. Compare with the scene: if a character's mood in your reply no longer matches their listed state (listed Calm, but your reply shows cold anger), that is a change, so give the new state.
- A character who arrived: their "id" from Known NPCs (or their <char> block), plus "posture" and "state". Anyone else (or a different person who shares a name) gets "id": "to_be_allocated" (with more than one new character in a reply: "to_be_allocated_2", "to_be_allocated_3"), "name" and "new": true, plus "traits" with [[TRAIT_KEYS]], the profile fields, and an "outfit" for what they wear now (clothing that fits their role: a guard wears armor, a uniform, boots), as in the example. [[NAME_RULE]]Bring in whoever the story needs; you do not need a list to do so. Their speaker block is ${speakerOpen('to_be_allocated')}...${SPEAKER_CLOSE}; the real id is filled in afterwards. A speaker tag holds ONLY the id: never put name, traits, posture, outfit or any other data in it. All character data goes in the <npcs> block.
- Track characters who matter: anyone with a name, and the first individual who speaks to or deals directly with [[USER]] (the guard who stops them at the gate, the innkeeper, a shopkeeper). Name an unnamed one by role, e.g. "Gate Guard". Guards, patrons and townsfolk who only watch or stand around are background: leave them out. At most [[MAX_NEW]] new characters per reply.
- A character who left: {"id": "...", "left": true}.
- A character who died: {"id": "...", "dead": true}. They leave the scene for good (their card is kept).
- Report only what your reply actually shows. Leave out everyone and everything that did not change.
- Every reply ends with the <npcs> block, even when nothing changed: write <npcs>[]</npcs>. A reply without it is incomplete.
- Never list [[EXCLUDE]].

Values:
- "posture" is one of: [[POSTURES]]
- "state" is one of: [[STATES]]
- "feelings" is the character's private thoughts right now, 1-2 sentences.
[[SPEAKER_RULE]]
[[OUTFIT_RULES]]

Example:
<npcs>
[
  {"id": "existing_id", "posture": "Sitting"},
  {"id": "other_id", "left": true},
    {"id": "to_be_allocated", "name": "Mara", "new": true, "traits": {[[TRAIT_EXAMPLE]]}, "posture": "Standing", "state": "Curious", "feelings": "Who are these people?", "description": "Traveling herbalist.", "details": "Lean, sun-browned, grey-streaked braid. Blunt and practical, distrusts nobles. Grew up in the hill villages; speaks in short sentences.", "height": "168 cm", "pronouns": "she/her", "sexuality": "heterosexual", "sexual_experience": "experienced", "outfit": {"wear": [{"name": "Green wool dress", "slots": ["upper_outer", "lower_outer"]}, {"name": "Linen shift", "slots": ["upper_inner", "lower_inner"]}, {"name": "Leather boots", "slots": ["feet_outer"]}, {"name": "Herb satchel", "slots": ["other"]}]}}[[USER_EXAMPLE]]
]
</npcs>

Known NPCs, the main cast of this story (their details appear in the scene when they are present):
[[LIBRARY]]
</npc_tracking_switch >`;







export const DEFAULT_OUTFIT_RULES = `Clothing:
- When someone's clothing changes, add "outfit" to their entry with only what changed: {"wear": ["item"], "remove": ["item"], "condition": {"item": "<condition>"}}. An item is a name ("Blue jeans") or {"name": "Blue jeans", "slots": ["lower_outer"]}. Putting an item on replaces whatever is in the same slots. A slot can also be set directly: {"lower_outer": "Blue jeans", "feet_outer": "none"}.
- Choose clothing that fits the situation, e.g. sleepwear in bed.
- <wearing> is what each character has on right now, and the only thing they have on: "nothing" means nothing. Its "exposure" (e.g. completely naked, topless, barefoot) is literal: describe and react to it accordingly, even if they wore something else earlier in the story.
- Any other list of clothing (a <wardrobe>, an inventory, an outfit catalog) is what a character OWNS, not what they wear: never describe it as worn unless it is in their <wearing>.
- "condition" is one of: [[CONDITIONS]]
- Slots: [[SLOTS]]`;






export const DEFAULT_SPEAKER_RULE = `Speaker blocks (mandatory in every reply):
- Everything a character does, says, or thinks goes inside ${speakerOpen('ID')}...${SPEAKER_CLOSE}: their actions, the narration about them, their inner thoughts, and all of their dialogue. Use their exact id from the scene; a new character uses ${speakerOpen('to_be_allocated')} until it has one.
- The tag holds only id="...", nothing else. Never add name, new, posture, traits, outfit or any other attribute to it; that data belongs in the <npcs> block.
- Open a new block every time the focus moves to another character. Only narration that belongs to no character (setting, weather, time passing) may stand outside a block. Never nest blocks.
- Write dialogue in plain double quotes ("like this") and inner thoughts in backticks (\`like this\`), without HTML or font tags.
- A reply without speaker blocks is wrong. Example of a correct reply (the ids are examples):
The fire crackles in the hearth.
${speakerOpen('ada')}Ada sets down the kettle. \`He looks exhausted.\` "You should rest."${SPEAKER_CLOSE}
${speakerOpen('bram')}Bram folds his arms. "He's fine."${SPEAKER_CLOSE}`;


export const DEFAULT_SPEAKER_REMINDER = `[Reminder: put each character's part of this reply inside ${speakerOpen('ID')}...${SPEAKER_CLOSE}. Characters in the scene: [[IDS]]. A new character uses ${speakerOpen('to_be_allocated')}. The tag holds only the id, never other data. Only narration that belongs to no one stays outside the blocks.]`;

export const DEFAULT_ASSIST_CARD_PROMPT = `You help write character cards for NPCs in a roleplay.
- Write only the fields you are asked for, in the language of the request.
- Keep every value consistent with the current card unless the request says otherwise.
- Be concrete and specific; avoid clichés and purple prose.
- Answer with one JSON object and nothing else.`;

export const DEFAULT_ST_IMPORT_PROMPT = `Convert the SillyTavern character card below into one NPC Book JSON object.

RULES:
1. Dedicated fields — EXTRACT AND INFER actively:
   - "name": character's display name.
   - "traits": fill EVERY Identity key ([[TRAIT_KEYS]]). Use both explicit facts AND clear implications from pronouns, appearance, dialogue, or role (e.g. "she/her" or "sundress" -> gender: "female"; "guardian of the forest" -> role: "forest guardian"; magical/ethereal being -> race: "forest spirit", or "human" if nothing non-human is implied). Only leave "" when there is truly zero clue. "age" is a whole number of years (e.g. 24; an ageless or ancient being: 99999), never words.
   - Profile fields: "height", "pronouns", "sexuality", "sexual_experience". Infer pronouns from how the card refers to them (e.g. "she/her"), height from stature cues if present, and leave "" only when genuinely unstated/unimplied.
   - "description": one short summary sentence for the user's library list only (never sent to the LLM in chat).
2. "outfit": extract every worn clothing item, footwear, armor, or accessory into [{"name": "...", "slots": ["..."]}].
   - Valid slot keys: [[SLOTS]].
   - Single-piece garments covering torso + legs (dress, sundress, gown, robe, jumpsuit) use ["upper_outer", "lower_outer"].
   - "piercings" and "other" stack multiple items; all other slots hold one item.
   - Optional "condition" ([[CONDITIONS]]) and optional "note". Return [] if no clothing is mentioned.
3. "dialogue": extract up to 5 short, representative spoken lines from example dialogue (or [] if none) as {"kind": "always" | "mood" | "situation", "value": "", "text": "..."}.
4. "details" — PRESERVE STRUCTURE & ALL DETAILS, STRIP ONLY MOVED FIELDS:
   - Do NOT summarize or rewrite into flowery prose. Keep the source card's concise/structured style (tags, lists, key-value lines, or short factual bullets) wherever possible.
   - Keep EVERY personality trait, physical feature (hair, eyes, skin, build, etc.), ability, quirk, speech style, and character fact — including concrete details revealed inside example dialogue.
   - STRIP OUT ONLY what was moved to dedicated fields: the character's name header, Identity keys ([[TRAIT_KEYS]]), Profile fields (height, pronouns, sexuality, sexual experience), clothing/outfit items (e.g. remove "black sundress" from body tags while keeping hair/eyes/skin), raw <START>/{{user}}/{{char}} dialogue blocks, and plot-only Scenario/Genre/Tags headers.

SOURCE SILLYTAVERN CARD:
[[CARD]]

Answer with ONLY one valid JSON object matching this shape (no markdown commentary):
[[JSON_SHAPE]]`;


export const DEFAULT_PORTRAIT_LLM_PROMPT = `Describe {{name}}'s portrait for an image generator. Use the template below.

STEP 1 – Fill every field in your reasoning.
Source for each field: the CHARACTER DATA and LATEST STORY MESSAGES provided below only.
If a field is not stated in the sources, write NONE, except SPECIES: if not stated, write human.

TEMPLATE
GENDER_TAG: 1girl or 1boy
SPECIES: e.g. human, elf (from race)
AGE: number + "years old"
FIGURE: 1 to 2 of: slender, petite, athletic, curvy, heavy
SKIN: color + "skin"
HAIR: length + color + "hair"
HAIRSTYLE: e.g. ponytail, loose, bun
EYES: color + "eyes"
FACE: 1 to 2 literal facial features if stated (e.g. freckles, beard, scar)
CLOTHING: upper-body items worn right now (from "Wearing right now"), each as color + material + item
ACCESSORIES: glasses, jewelry, hats etc. worn right now
EXPRESSION: one word
SETTING: 1 to 3 words

STEP 2 – Check every field.
- Is it stated in the sources? If not, change it to NONE.
- Does it follow the field's format? If not, fix it.
- Is it a literal visual word? No metaphors, no names, no personality, no actions.

STEP 3 – Output.
Join the fields in template order with ", ".
Remove every NONE field.
Output only that line.`;


export const COLOR_PALETTE = ['#e6a0c4', '#8ecae6', '#f4a261', '#90be6d', '#c77dff', '#ffd166', '#ef476f', '#06d6a0', '#a0c4ff', '#ffadad', '#bdb2ff', '#caffbf', '#f28482', '#84a59d', '#e9c46a', '#9bf6ff'];
export const HEX_RE = /^#[0-9a-f]{6}$/i;

/** Concrete example values for the tracking prompt (smaller models copy "..." literally). */
export const TRAIT_SAMPLES = { race: 'human', species: 'human', age: 41, gender: 'female', sex: 'female', role: 'herbalist', job: 'herbalist', occupation: 'herbalist', class: 'commoner' };

export const DEFAULT_USER_RULE = `- When [[USER]]'s posture or clothing changes, add {"id": "user"} with only what changed ("posture" from the list above, "outfit" as for everyone else). Never give [[USER]] a state or feelings.`;

export const DEFAULTS = {
    enabled: true,
    debug: false,
    injectMode: 'pm', // 'pm' = Prompt Manager entries / macros, 'auto' = extension prompt with depth
    scenePosition: 1, sceneDepth: 2, sceneRole: 0,
    instrPosition: 1, instrDepth: 0, instrRole: 0,
    instructions: DEFAULT_INSTRUCTIONS,
    sceneHeader: '',
    personaInUser: true,
    nameMatch: 70, // how close (%) a new character's name must be to a known one before the user is asked who it is
    threshold: 50,
    numericTolerance: 2,
    autoCreate: true,
    newNpcsTemporary: true, // new NPCs the LLM brings in belong to their chat only (instance.temporary), never stored in the NPC Library
    trackChar: true,
    traitKeys: ['race', 'age', 'gender', 'role'],
    postures: ['Standing', 'Sitting', 'Lying down', 'Kneeling', 'Crouching', 'Leaning', 'Walking', 'Running'],
    states: ['Calm', 'Happy', 'Amused', 'Excited', 'Curious', 'Suspicious', 'Determined', 'Stern', 'Annoyed', 'Angry', 'Nervous', 'Embarrassed', 'Afraid', 'Sad', 'Tired', 'Injured', 'Asleep', 'Unconscious'],
    rosterCollapsed: false,
    trackUser: true,
    wrapUser: false, // scene bar toggle: the user's sent messages are wrapped in <character_card id="user">
    speakerPortraits: true,
    speakerPortraitSize: 40,
    autoPortraits: true,
    portraitPrompt: 'portrait of {{name}}, head and shoulders, {{traits}}, {{details}}',
    portraitMode: 'llm',
    portraitFraming: true,
    portraitPrefix: 'solo, portrait, head and shoulders, upper body, looking at viewer, face in frame, centered',
    portraitNegative: 'close-up, extreme close-up, cropped head, head out of frame, partial face, cut off, multiple people, text, watermark',
    portraitLlmPrompt: DEFAULT_PORTRAIT_LLM_PROMPT,
    dialogueColors: true,
    describeExposure: true,
    speakerRule: DEFAULT_SPEAKER_RULE,
    speakerReminder: DEFAULT_SPEAKER_REMINDER,
    trackOutfits: true,
    folders: [],
    folderCollapsed: [],
    autoFolder: '',
    maxNewPerReply: 2,
    assistCardPrompt: DEFAULT_ASSIST_CARD_PROMPT,
    stImportPrompt: DEFAULT_ST_IMPORT_PROMPT,
    outfitRules: DEFAULT_OUTFIT_RULES,
    conditions: ['Worn', 'Loosened', 'Disheveled', 'Wet', 'Dirty', 'Bloody', 'Torn'],
    useNamePool: false,
    boyNames: [],
    girlNames: [],
    personas: {},
    library: {},
};

export const SLOT_LABEL = Object.fromEntries(SLOTS.map(x => [x.key, x.label]));
