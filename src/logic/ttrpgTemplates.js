// TTRPG templates: which ruleset every TTRPG extension follows. NPC Book owns the list of templates (their ids and
// names), the default for new chats and each chat's choice; each extension keeps its own rules for every template
// (in its own settings, by the template's id). Core is built in and read-only: every extension's Core rules. A
// template an extension has no rules for is empty in it. Pure: the registry is passed in.
//
// The registry, kept in NPC Book's settings: { default: id (for new chats), items: { [id]: { name } } }.

export const CORE_TEMPLATE = Object.freeze({ id: 'builtin:core', name: 'Core rules' });

const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

/** An id made from a name: "Fantasy World" → "fantasy-world". */
export const slugId = (name) => String(name ?? '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'template';

/** An id for `name` that `taken(id)` says is free. */
export function uniqueId(name, taken) {
    const base = slugId(name);
    let id = base;
    for (let n = 2; taken(id); n++) id = `${base}-${n}`;
    return id;
}

/** A registry with nothing of the user's: Core for new chats. */
export const emptyRegistry = () => ({ default: CORE_TEMPLATE.id, items: {} });

/** reg as a registry (a missing or broken part: its empty value). Changes reg in place and returns it. */
export function fixRegistry(reg) {
    if (!isObj(reg.items)) reg.items = {};
    if (typeof reg.default !== 'string') reg.default = CORE_TEMPLATE.id;
    return reg;
}

/** Whether id names a template: Core or one of the user's. */
export const templateExists = (reg, id) => id === CORE_TEMPLATE.id || isObj(reg.items[id]);

/** Every template: [{ id, name, builtIn }], Core first, then the user's by name. */
export function templateList(reg) {
    const mine = Object.entries(reg.items).filter(([id, t]) => isObj(t) && id !== CORE_TEMPLATE.id)
        .map(([id, t]) => ({ id, name: String(t.name || id), builtIn: false }))
        .sort((a, b) => a.name.localeCompare(b.name));
    return [{ ...CORE_TEMPLATE, builtIn: true }, ...mine];
}

/** The name of template id ('' when there is none). */
export const templateName = (reg, id) => templateList(reg).find(t => t.id === id)?.name ?? '';

/** The default for new chats (Core when it names no template). */
export const defaultId = (reg) => (templateExists(reg, reg.default) ? reg.default : CORE_TEMPLATE.id);

/** The template in use: the chat's choice (chatId; null: no chat, or none chosen) when it names one, else the default. */
export const activeId = (reg, chatId) => (chatId && templateExists(reg, chatId) ? chatId : defaultId(reg));

/** Why name can't be a template's name (except template except, when renaming): a message, or ''. */
export function nameError(reg, name, except = '') {
    const n = String(name ?? '').trim();
    if (!n) return 'Type a name first.';
    if (templateList(reg).some(t => t.id !== except && t.name.toLowerCase() === n.toLowerCase())) return `There is already a template called "${n}".`;
    return '';
}

/** Add a template named name (checked with nameError first): its id. */
export function addTemplate(reg, name) {
    const id = uniqueId(name, (x) => templateExists(reg, x));
    reg.items[id] = { name: String(name).trim() };
    return id;
}

/** Rename template id (not Core). */
export function renameTemplate(reg, id, name) {
    if (isObj(reg.items[id])) reg.items[id].name = String(name).trim();
}

/** Delete template id (not Core); the default goes back to Core when it was the default. */
export function removeTemplate(reg, id) {
    if (id === CORE_TEMPLATE.id) return;
    delete reg.items[id];
    if (reg.default === id) reg.default = CORE_TEMPLATE.id;
}
