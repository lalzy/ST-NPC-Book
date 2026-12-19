# Extending NPC Book

NPC Book can be extended by other SillyTavern extensions ("sister extensions"). A sister extension can add its own data to every character (NPCs and your persona), its own editor tabs, its own lines in the prompt, read what the AI writes about each character, and change what NPC Book sends or reads. You never need to fork NPC Book to add a field.

Typical uses:

- **Stat sheets** for a game system (Ironsworn, D&D, GURPS®, your own).
- **One extra tracked field**, such as occupation, faction, hunger or reputation.
- **Prompt tweaks**, such as rewriting the scene text or adding your own `[[PLACEHOLDERS]]` to the tracking prompt.

NPC Book's own **Wardrobe** and **Relationships** features are sister extensions built only on this API (`NPCBook-Wardrobe`, `NPCBook-Relationships`), so they are full-size, real examples. Small, commented examples are in [`examples/`](examples/) (start with [`examples/README.md`](examples/README.md)). The numbered ones go from simplest to more involved:

| Example | Shows |
|---|---|
| [`examples/01-identity-field`](examples/01-identity-field/index.js) | Adds one field ("Occupation") to every card's Identity section with `fields` (API 12). |
| [`examples/07-biography-section`](examples/07-biography-section/index.js) | A new card section, Biography, with Goals, Likes and Fears (`sections`, API 13). |
| [`examples/08-field-dependency`](examples/08-field-dependency/index.js) | Primary hormone worked out from gender (`dependsOn` + `derive`, API 13). |
| [`examples/chat-card`](examples/chat-card/index.js) | One field shown on both the NPC Library card and a chat NPC's own **Card** (API 37). |
| [`examples/02-tab-and-button`](examples/02-tab-and-button/index.js) | A new card tab (`cardTab`) and a new scene-bar button (`sceneButton`). |
| [`examples/03-restyle`](examples/03-restyle/index.js) | Changes how the scene bar looks with `ui.injectStyle`. |
| [`examples/06-key-phrase`](examples/06-key-phrase/index.js) | A key phrase in your or the AI's message runs a function (`npcbook:message`, `removeFromScene`). |
| [`examples/occupation`](examples/occupation/index.js) | One tracked text field, in about 60 lines: editor tab, prompt line, placeholder, reading the AI's entries, scene XML. |
| [`examples/simple-stats`](examples/simple-stats/index.js) | A stat sheet: HP that the AI changes during play (rolls back with swipes), stats and notes, a scene-bar button, writing data with `setExtData`. |

To try one, copy its folder to `SillyTavern/data/<your-user>/extensions/` and reload SillyTavern.

---

## 1. Getting started

A sister extension is an ordinary SillyTavern extension: a folder with a `manifest.json` and a JS file. NPC Book exposes its API on `window.NPCBook` and fires `npcbook:ready` when that is set. Extensions can load in any order, so handle both cases:

```js
function register(api) {
    api.registerExtension({
        id: 'my_ext',                 // unique; also the key your data is stored under
        label: 'My extension',
        defaultData: () => ({ value: '' }),
        cardTab: {
            label: 'My tab',
            render(host, { data }) {  // host is a jQuery element; data is a draft NPC Book saves on Save
                host.html(`<input class="text_pole" value="${api.util.esc(data.value)}">`);
                host.find('input').on('input', e => { data.value = e.target.value; });
            },
        },
        sceneXml: ({ data }) => (data?.value ? `<my_ext>${api.util.xt(data.value)}</my_ext>` : ''),
    });
}

if (window.NPCBook) register(window.NPCBook);
else document.addEventListener('npcbook:ready', e => register(e.detail), { once: true });
```

Check `api.apiVersion` (currently **30**) if you rely on something newer than the version that introduced it (listed in section 9).

---

## 2. Where your data lives

Every character carries an `ext` object, and your data is `ext[<your id>]`. It can be any JSON-serialisable value (an object is usual). There are four places it can live:

| Scope | What it is | Saved in | Written by |
|---|---|---|---|
| `template` | The NPC Library card, the blueprint for new chats. | Extension settings | Card tab Save, `fromTracker`, `setExtData(…, {scope:'template'})` |
| `instance` | This chat's own copy of an NPC. It is copied from the card the first time the chat meets the NPC, then changes on its own. | The chat, per message, so **it rolls back on swipe or delete** | Instance sheet Save, `onTrackerEntry`, `setExtData(…)` |
| `persona` | Your persona's sheet, shared by all chats. | Extension settings | Persona sheet Save, `setExtData(…, {scope:'persona'})` |
| `user` | This chat's copy of the persona data. It only exists once something writes it. | The chat, per message (rolls back) | `onTrackerEntry` for the user entry, `setExtData(…, {scope:'user'})` |

Rules of thumb:

- Inside a chat, an NPC's data **always** comes from its instance. Editing the library card afterwards does not change chats that already met that NPC.
- For the user, the prompt uses the chat copy when there is one, and the persona sheet otherwise. Once your extension writes a chat copy, later edits to the persona sheet won't show in that chat until you write the chat copy again.
- `defaultData()` is used when a character has no data for your extension yet (editors and sheets).

---

## 3. Registration contract

`NPCBook.registerExtension(def)`. Only `id` is required. Registering the same `id` again replaces the earlier definition, and `NPCBook.unregisterExtension(id)` removes it (stored data is kept).

Every hook is called inside a try/catch. A hook that throws is logged to the console and skipped, so it never breaks NPC Book or other extensions.

### Identity

| Member | Type | Notes |
|---|---|---|
| `id` | string | Required. Also the key in `ext`. Use something unique and stable, such as `ironsworn`. |
| `label` | string | Display name, used as a fallback for tab and button labels. |
| `defaultData()` | `() → data` | Starting data for a character that has none. |

### UI

| Member | Called | Arguments |
|---|---|---|
| `cardTab: { label, icon?, render(host, ctx), onSave?(info) }` | When an NPC card opens in the library (as a tab), and when the sheet is opened from a character in the scene bar (as a popup, chat copy only). | `host`: a jQuery element to fill. `ctx`: `{ data, template, isNew, kind: 'char', id, scope }` (`scope` is `'template'` or `'instance'`; for an instance, `template` is the instance). `data` is a mutable draft, saved when the user presses Save. `onSave({ id, scope, data })` runs after NPC Book stored it, e.g. to update other characters. |
| `chatTab: true` or `{ label?, icon?, wide?, render? }` | Needs `cardTab`. Shows your sheet as a **tab** in a chat NPC's scene-bar popover (next to State and Outfit) instead of a separate sheet button. | `render` defaults to `cardTab.render`, with the same `ctx` (`scope: 'instance'`). `data` is a draft saved by the popover's Save, then `cardTab.onSave({ id, scope: 'instance', data })` runs. `wide: true` widens the popover while your tab is open. `label` defaults to `cardTab.label`. If your `outfitCatalog` has an `editLabel`, its button on the Outfit tab switches to your tab. |
| `personaSheet: { label, icon?, render(host, ctx), onSave?(info) }` | As a tab in the persona window (Persona Management → NPC Book), and as a button in your own scene-bar popover. | `ctx`: `{ data, kind: 'user', name, id: 'user', scope: 'persona', subject }` (`subject` is the stored persona data). Saved to the `persona` scope. |
| `sheetLabel` | string | Label of the sheet button in an NPC's scene-bar popover (only when there is no `chatTab`). Default: `"<cardTab.label> sheet"`. |
| `sceneTabs: [{ id, label, icon?, kinds?, wide?, render(host, ctx) }]` | (API 14) Extra **tabs on the scene cards**: the popover a character in the scene bar opens, for an NPC (next to State and Outfit) and for you (your own card gets a tab bar: State, then these). Any number per extension; works with or without `cardTab` / `chatTab`. When the tabs don't fit on one line, the card's tab bar wraps onto a second row. | `kinds`: `['char']` (NPC cards), `['user']` (your card) or both (default). `ctx`: on an NPC card `{ data, template, instance, isNew: false, kind: 'char', id, scope: 'instance', tab }`; on your card `{ data, kind: 'user', id: 'user', name, scope: 'persona', subject, tab }`. `data` is a draft of your data for that character (the instance's, or your persona's; `defaultData()` when there is none), shared with your other tabs on that card and with your `chatTab`. The card's Save stores it (only the data of the extensions with a tab on that card: what another extension stored with `setExtData` while the card was open is kept), then `cardTab.onSave({ id, scope: 'instance', data })` (NPC) or `personaSheet.onSave({ id: 'user', scope: 'persona', data })` (you) runs. `wide: true` widens the popover while the tab is open. `first: true` (API 21): the tab goes before State and the card opens on it (the first such tab when several ask). |
| `sceneSide(instance)` | Each time the scene bar is drawn, for every character in the scene (API 10). | Return `'enemy'` to show them on the right of the scene bar (after a divider), `'friendly'` for the left, or `undefined` to leave it to others. Without an answer, an instance whose card has `enemy: true` (or `kind: 'enemy'`) is an enemy. The bar only splits while an enemy is present. |
| `newNpcBlocked()` | `() → '' \| reason` | (API 23) Asked before an NPC is made by hand. A reason forbids it for now: the scene bar's + picker has no **New NPC…** (NPCs already made can still be added), and the NPC Library's New buttons show the reason instead of a blank card. NPCs the LLM brings in are not made by hand and still come in. The character sheet's Playmode uses it. |
| `sceneButton: { icon, title, active?, onClick(anchorEl) }` / `sceneButtons: [ … ]` | An icon in the scene bar head; `sceneButtons` (API 28) adds several, each with the same members, after `sceneButton`. | `icon` and `title` are strings or functions returning them (`icon` is a Font Awesome class, such as `'fa-dice-d20'`). `active() === false` dims it. Call `NPCBook.refreshScene()` after changing what it shows. |

Icons default to `fa-table-list` (sheets) and `fa-puzzle-piece` (scene buttons).

### Fields: values in the card's own sections (API 12)

`fields` adds values to every NPC card that sit among NPC Book's own fields instead of on a tab. NPC Book draws them in the card editor (the NPC Library card) and, since API 37, on a chat NPC's own card too (the **Card** button of its scene-bar popover: this chat's copy, saved to the instance's `ext`), in the same place and format. It sends them in `{{npcScene}}`, asks the AI for them and stores what it writes back. Sections (`sections`, API 13) are drawn on both cards the same way. No other hook is needed. See [`examples/chat-card`](examples/chat-card/index.js).

```js
api.registerExtension({
    id: 'my_ext',
    fields: [
        { name: 'Occupation', place: 'identity' },
        { name: 'Goals', place: 'profile', after: 'pronouns', prompt: 'life-goal' },
        { name: 'Title', place: 'root', before: 'name' },
    ],
});
```

| Member | Notes |
|---|---|
| `name` | Required. The label in the card editor (`"Goals"`). |
| `place` | `'root'`, `'identity'` (default), `'profile'`, or the id of a section from `sections` (API 13, below). **root**: the card's top block (ID, Name, Folder, Dialogue color); in the prompt, an attribute of `<char …>`. **identity**: the Identity section; in the prompt, an attribute of `<identity …/>` among the Identity keys. **profile**: the Profile section; in the prompt, an attribute of `<identity …/>` among the profile attributes. |
| `before` / `after` | An existing field of that place to sit next to, in the editor and in the prompt. root: `id`, `name`, `folder`, `color` (the prompt has only `name` and `id`). identity: your Identity keys (Settings → Identity keys). profile: `height`, `pronouns`, `sexuality`, `sexual_experience`. Another extension's field can be named by its `prompt`. Not given or not found: the end of the section. |
| `type` | `'string'` (default), `'number'` or `'boolean'` (a checkbox; sent only when true). |
| `prompt` | The prompt-return name: the attribute the AI sees (`life-goal="to become a super star"`) and the key it writes back in a tracker or greeting entry (top level or inside `"traits"`; `life_goal` and `Life Goal` match too). Default: `name` in lower case, spaces as `_`. |
| `key` | Storage key. Default: `prompt`. |
| `placeholder` | Grey hint text in the empty box. |
| `dependsOn` | (API 13) The field this one is worked out from: an Identity key (`'gender'`), a profile field (`'pronouns'`), `'name'` / `'id'`, or another extension field's `prompt`. Makes the field **derived**. |
| `derive` | (API 13) How a derived field is worked out. A map `{ 'male\|man\|boy': 'testosterone', 'female\|woman\|girl': 'estrogen', '*': 'N/A' }`: each key is matched against the words of the source value (`\|` separates alternatives), `'*'` is everything else (an empty source too). Or a function `(sourceValue, card) => value`. A derived field shows as a read-only box that follows its source while you edit, is worked out each time it is shown or sent (never stored), and the AI is neither asked for it nor able to overwrite it. Read it with `getFieldValue`. |
| `llm` | (API 35) `false`: the field is the card's own, not the AI's. It is never sent in `{{npcScene}}`, never asked for, and never read from tracker or greeting entries (e.g. which TTS voice an NPC speaks with). |
| `pick` | (API 35) `async ({ value, card }) => newValue`. The field is chosen, not typed: the editor shows a read-only box and a button next to it that calls `pick` (open your own picker there). Resolve to `undefined` to keep the value, `''` to clear it. `card` is the card as the editor shows it now (unsaved). |
| `display` | (API 35) `(value) => text` shown in a picked field's box, e.g. a name for a stored id. Default: the value itself. |
| `pickIcon` | (API 35) Font Awesome class of the pick button. Default `fa-list`. |
| `instruction` | Your own line for the AI about this field. Without one, identity fields are listed with the Identity keys (`[[TRAIT_KEYS]]`), and root / profile fields get one shared line in the tracking rules. |

**Sections (API 13).** `sections: [{ id, label, hint?, before?, after?, prompt? }]` adds a section to the card editor next to Identity and Profile. `before` / `after` is `'identity'`, `'profile'` or another section's id (default: the end). Fields join it with `place: '<id>'`. In the prompt it is its own element after `<identity/>`, named `prompt` (default: the id): `<biography goals="…" likes="…"/>`; a section with no values is left out. Its fields are asked for in the tracking rules like root / profile fields.

```js
api.registerExtension({
    id: 'my_bio',
    sections: [{ id: 'biography', label: 'Biography', after: 'profile' }],
    fields: [
        { name: 'Goals', place: 'biography' },
        { name: 'Primary hormone', place: 'identity', after: 'gender', dependsOn: 'gender',
          derive: { 'male|man|boy': 'testosterone', 'female|woman|girl': 'estrogen', '*': 'N/A' } },
    ],
});
```

Values are stored in your extension's data on the card, `ext[<id>][key]`, so they are copied into chats with the card, roll back with swipes, show in the Sync dialog, and work with `getExtData` / `setExtData`. Fields are for NPC cards (not the persona).

### Window header and extension libraries (API 9)

| Member | Called | Arguments / return |
|---|---|---|
| `modalButton: { icon, title, label?, active?, onClick(anchorEl) }` (or an array of them) | A button in the NPC Book window header (`.npcb-modal-head`, before Import / Export / Close). | `icon` (Font Awesome class), `title` and `label` are strings or functions returning them. `active() === false` dims it. Call `NPCBook.refreshModalButtons()` after changing them. |
| `templateLibrary: { label, getAll(), claim?(entry, template), add?(template, entry), open?(id), repeatable? }` | Your own store of cards next to the NPC Library (for example a Bestiary of enemies). | `getAll()` returns `{ [id]: card }` with NPC Book's card shape. NPC Book then treats those ids as taken (ids are unique across the NPC Library and every extension library), finds those cards by id or name (`<character_card id="…">` speaker blocks, tracker matching, greetings, `addToScene`), and copies them into chats like NPC cards. When the tracker creates a NEW character, the first library whose `claim(entry, template)` returns true gets it through `add(template, entry)` instead of the NPC Library (your other `fromTracker` data is already on `template.ext`). `open(id)` is used by the chat popover's **Card** button for your cards. `repeatable: true` (API 22): each card is a kind (a Bestiary creature), so a scene may hold several of it: a NEW tracker entry that matches one already in the scene, or adding it again from the scene bar's picker, makes another instance (`goblin_2`, `instanceOf` the card). A single card can say the same with `repeatable: true`. The scene bar numbers them (#1, #2…). |

### Prompt: what the AI is told

| Member | Called | Arguments / return |
|---|---|---|
| `instructions({ autoCreate })` | Each time the tracking prompt (`{{npcInstructions}}`) is built. | Return text to add to the tracking rules (where `[[OUTFIT_RULES]]` sits), or `''`. |
| `placeholders: { KEY: () → string }` | Same. | Fills `[[KEY]]` anywhere in the tracking prompt, including a prompt the user edited and your own `instructions` text. Built-in placeholders are filled first and can't be overridden. |
| `sceneXml(subject)` | For each character in `{{npcScene}}`, only when that character has data for your extension (always, with `sceneXmlAlways: true`). | `subject`: `{ kind: 'char' \| 'user', name, id?, template?, instance?, data, scene, sceneIds }`. For NPCs, `template` and `instance` are the chat instance. For the user, `subject` is the persona data and `user` this chat's user state. `scene` is the scene being described (`{ instances, active }`), `sceneIds` its active ids. A character out of the scene that is sent because it was mentioned (API 34, `<mentioned_characters>`) is not in `sceneIds`. Return an XML snippet (or `''`). Escape with `util.xa` (attributes) and `util.xt` (text). |
| `transformInstructions(text, { autoCreate })` | After the whole tracking prompt is built. | Return the new text, or `undefined` to leave it. Extensions run in registration order, each seeing the previous result. |
| `transformScene(text, { roster })` | After the whole scene text is built (only when it isn't empty). | Same as above. |

### Tracking: what the AI writes

After each reply, NPC Book reads the `<npcs>` JSON block the AI wrote. Each entry is one character, with `id`/`name` plus whatever changed. Your `instructions` tell the AI which extra keys to write, and these hooks read them.

| Member | Called | Arguments / return |
|---|---|---|
| `transformEntry(entry, { source, messageIndex })` | First, for every entry, before NPC Book reads it. `source` is `'tracker'` (a reply's `<npcs>` block) or `'greeting'` (a greeting's `characters` block). | Return a new entry object to replace it, `undefined` to keep it, or `null` to drop it. Use this to rename keys, fix common AI mistakes, or move your data into NPC Book's fields. |
| `fromTracker(entry, template)` | When the tracker creates a **new** NPC (before its first chat instance is copied). | Return starting data for the new card, or a falsy value for none. |
| `onTrackerEntry(info)` | For **every** applied entry: NPCs that are new, returning or already present, and the user's entry. Also for each greeting cast entry. Not called for entries that say a character left. | `info`: `{ kind: 'char' \| 'user', source, id, name, entry, data, isNew, instance?, scene?, user?, text? }` (`scene`: the scene being built, for a tracker entry and, API 34, a greeting's cast entry, where every character of the block is already in it, temporary ones included; `user`: the chat's user state, for the user's entry; `text`, for a tracker entry: `{ user, reply }`, the player's last message and the reply itself with its tracker block cut out, API 26). `data` is a **copy** of the character's current chat data (or `null`). For the user, it falls back to the persona sheet. Return the new data, or `undefined` for no change. The result is stored on the chat (`instance` / `user` scope), so it rolls back with swipes. Treat `instance` as read-only. |
| `entryKeys: [string]` | Greeting cast blocks. | Keys your extension owns (such as `['occupation']`). NPC Book won't warn "unknown field" about them. |

| `onInstanceCreate({ instance, template, data })` | When a chat first meets an NPC and copies its card into a chat instance. | `data` is a copy of your data on the new instance (copied from the card), or `null`. Return the instance's data (e.g. remember where values started), or `undefined` to keep it. |

Order for one reply: `transformEntry`, then NPC Book applies its own fields (including clothing, see below), then `fromTracker` for new NPCs, then `onTrackerEntry`.

### Clothing: the paperdoll and `outfitCatalog`

NPC Book tracks what everyone wears, per slot (head, upper outer, feet…), in a paperdoll. Out of the box anyone can wear anything: the user types items into a slot, and the AI names them (`"outfit": {"wear": ["Blue jeans"]}`, or a slot map `{"lower_outer": "Blue jeans"}`). Worn items are self-contained: `{ id, name, slots, condition, note? }`.

An extension can offer known items and limit what can be worn:

| Member | Called | Arguments / return |
|---|---|---|
| `outfitCatalog(ctx)` | Each time a paperdoll opens a slot, and for every outfit change the AI or a greeting makes. | `ctx`: `{ source: 'editor' \| 'tracker' \| 'greeting', kind: 'char' \| 'user', id, subject, ext }`. `ext` is the character's ext data (in editors, the unsaved draft, so your own tab's edits show at once). Return `{ items, strict?, editLabel?, editIcon?, onEdit? }` or `undefined`. `items` are offered per slot and matched first. With `strict`, anything else is refused (the paperdoll hides its free "Put on something" field, and the AI's unknown items are ignored). `editLabel` adds a button under the paperdoll that opens your sheet for that character (or calls `onEdit`). |

The Wardrobe extension is the full example: its catalog is the character's wardrobe, strict while "Only wear what is in the wardrobe" is on, and its `onTrackerEntry` adds new clothing from the story to the wardrobe.

---

## 4. API reference (`window.NPCBook`)

| Member | Description |
|---|---|
| `apiVersion` / `version` | `36`. |
| `registerExtension(def)` / `unregisterExtension(id)` | See section 3. |
| `getScene()` | `{ roster: [{ id, name, instance }], userName }`: who is in the scene now. |
| `getRosterAt(messageIndex)` | Who was in the scene at a chat message. |
| `getInstance(ref)` | This chat's instance of an NPC (by id or name), active or not, or `null`. |
| `resolveNpc(ref)` | Id for an id or name (such as an `<character_card id="…">` the AI wrote): the chat's instances first, then the library. |
| `getLibrary()` / `getTemplate(id)` | The NPC Library / one card. |
| `getUser()` | This chat's user state (`posture`, `outfit`, and `ext` once written), or `null`. |
| `getPersonaIdentity({ scope? })` | `{ gender, sexuality, sexualExperience }` (API 27), `''` when not filled. The persona's identity is a template, like an NPC card (API 30): set in Persona Management (**NPC Book** button → Identity), copied by a chat's user when the chat starts, changed for that chat on the user card, and pulled in again with the user card's **Sync** when the persona changes. Default: this chat's user's; `scope: 'persona'` (or no chat open): the persona's own. Only `gender` is sent to the LLM (`<identity gender="…"/>` in `<user>`, when filled). |
| `getChatScene()` / `getPromptScene()` | The open chat's scene `{ instances, active }` as stored now / as the next prompt describes it (read only). |
| `getSettings()` | NPC Book's settings (read only): `postures`, `states`, `conditions`, `trackOutfits`, `traitKeys`, … |
| `openSheet(ref, extId, { scope })` | Open an extension's sheet for a character in a popup (`'instance'`, `'template'` or `'persona'`). |
| `getPersonaData(extId)` | Your persona-sheet data. |
| `getFields()` | Every registered field, normalized: `[{ extId, name, place, before, after, type, prompt, key, placeholder, instruction, dependsOn, derive }]` (API 12). |
| `getSpeakerParts(text)` | (API 35) A reply split into its parts, in order: `[{ speaker, text }]`, `speaker` = the id of an `<character_card id>` speaker block or `null` for narration. The `<npcs>` tracker block is left out; the text is otherwise as written (Markdown untouched). |
| `getSections()` | Every registered section: `[{ extId, id, label, hint, before, after, prompt }]` (API 13). |
| `getFieldValue(ref, name, { scope })` | One field's value for a character, derived fields worked out. `name`: an extension field's prompt name or label, an Identity key, a profile field, `name` or `id`. `scope`: `'instance'` (default) or `'template'` (API 13). |
| `getExtData(ref, extId, { scope })` | A copy of the data for one character. `scope`: `'instance'` (default), `'template'`, `'persona'`, `'user'`. For `persona`/`user`, `ref` is ignored. |
| `setExtData(ref, extId, data, { scope })` | Write and save the data, then refresh the scene bar and prompts. Returns `true` when written. The `instance` and `user` scopes write to the latest message, like a manual edit. |
| `refreshScene()` | Redraw the scene bar and refresh the prompts. |
| `refreshPrompts()` | Refresh the injected prompts only. |
| `openPersonaCharacter(tab?)` | Open the persona window (`'wardrobe'` or `'ext:<id>'`). |
| `saveSettings()` | Save extension settings, after you change a template or persona object directly. |
| `getAnyTemplate(id)` / `getAllTemplates()` | A card / every card from the NPC Library and all extension libraries (API 9). |
| `isIdTaken(id)` / `uniqueTemplateId(base)` | Whether an id is used in any library / a free id made from a name (API 9). |
| `libraryOf(id)` | `'npcbook'`, the extension id whose `templateLibrary` holds the card, or `null` (API 9). |
| `addToScene(id, { another? })` / `removeFromScene(id)` | Put a card (any library) into this chat's scene / take it out (API 9). `another: true` (API 22): one more of a repeatable card already there (returns the new instance id). |
| `createTemporary(def, { active?, type? })` | (API 34) A temporary character: a new instance in this chat made from a JSON card definition (the NPC card shape: `{ name, id?, description?, details?, traits?, outfit?, ext?, … }`, `name` required). It is never stored as a card in any library; the instance has `temporary: true` and `instanceOf` is its own id. In the scene unless `active: false` (then the chat knows them but they are not in the scene). Returns its id (the definition's `id` or one made from the name, kept unique across every library and this chat), or `null` (no chat, or no name). `type`: `'main'` (main cast) or `'support'` (the default). `onInstanceCreate` runs for it as for any new instance. Greetings make one with a cast entry's `"temporary": { card }`. |
| `isRepeatable(card)` | (API 22) Can a scene hold several of this card (a template or an instance)? |
| `markDead(id)` | A character died: take it out of this chat's scene for good and mark its instance `dead: true`. The card and the instance are kept (API 11). The tracker does the same for an entry with `"dead": true` (or a state of dead / slain / killed), and ignores later entries for a dead character unless they say `"dead": false`. |
| `getCardTabs()` | Every registered `cardTab` as `{ id, label, icon, render, onSave, defaultData }`, so an extension library can show the same tabs as an NPC card (API 9). |
| `closeLibrary()` / `refreshModalButtons()` | Close the NPC Book window / redraw the header buttons (API 9). |
| `util` | `esc` (HTML), `xa` (XML attribute), `xt` (XML text), `normalize`, `slugify`, `indent`, `clone`, `uniqueId`, `pickEnum`, `cleanId`, `initials`, `parseJson` (lenient JSON, e.g. for LLM answers), `downloadJson(obj, filename)` (save as a JSON file, API 25), `uploadFile(blob, name, ext)` → `Promise<path>` (keep a file on the server under the user's files, saved as `<name>_<time>.<ext>`; resolves with its served path `/user/files/…`, API 36), `deleteFile(path)` (delete it again; a file already gone counts as deleted, API 36). |
| `clothing` | The clothing model: `SLOTS`, `SLOT_LABEL`, `STACKING_SLOTS`, `inferSlots`, `normalizeSlot(s)`, `findItem`, `findItemLoose`, `makeItem`, `wearItem`, `outfitBySlot`, `resolveOutfit`, `applyClothing`, `exposureSummary`. |
| `ui` | NPC Book's UI pieces, so extensions look the same: `avatarHtml`, `injectStyle`, `bindTabs`, `closePopovers`, `placePopover`, `openCard(id, tab)`, `openInstanceEditor(id, anchor)`, `personaAvatar()`. |

Objects returned by `getScene`, `getInstance`, `getLibrary` and `getTemplate` are live. Read them freely, but write through `setExtData` (or save yourself) so changes are stored correctly.

---

## 5. Events

Listen on `document`:

| Event | `detail` | When |
|---|---|---|
| `npcbook:ready` | the API object | Once, when NPC Book has started. |
| `npcbook:message` | `{ idx, swipeId, type }` | A reply is final: its tracker block was removed and the scene saved. Good for TTS, logging or follow-up actions. |

---

## 6. Recipes

**Add one field to a card section (such as occupation in Identity).** Use `fields`. See `examples/01-identity-field`.

**Add one tracked field on its own tab.** Use `defaultData`, `cardTab`, `instructions` (tell the AI the key), `fromTracker` (new NPCs), `onTrackerEntry` (changes), `entryKeys` (greetings) and `sceneXml`. See `examples/occupation`.

**A game-system stat sheet.** Same as above, plus `personaSheet` for the player. Keep values the AI changes during play (HP, momentum, conditions) in `onTrackerEntry` so they roll back with swipes. See `examples/simple-stats`.

**Fix or reshape what the AI writes.** Use `transformEntry`. For example, map `"job"` to `"occupation"`, or split a combined field.

**Change the prompt without forking.** Use `placeholders` for new `[[KEYS]]` users can place, `transformInstructions` / `transformScene` for full rewrites, and `sceneXml` for per-character additions.

**Act after each reply.** Listen for `npcbook:message`, then use `getScene()` / `getExtData()`.

**Limit or suggest clothing.** Use `outfitCatalog` (see the Wardrobe extension).

**Per-chat copies that remember where they started.** Use `onInstanceCreate` (see the Relationships extension, which marks what changed in this chat).

**Add a tab to the scene cards (NPCs and you).** Use `sceneTabs`. NPC Book - Character Sheet adds its Equipment tab (what is in which hand) this way:
```js
api.registerExtension({
    id: 'my-sheet', label: 'My sheet', defaultData: () => ({ held: { primary: '', off: '' } }),
    sceneTabs: [{
        id: 'equipment', label: 'Equipment', icon: 'fa-hand-fist', kinds: ['char', 'user'],
        render(host, ctx) {
            // ctx.data is the draft for this character (NPC instance or your persona): change it, the card's Save stores it
            host.html(`<label>Primary hand <input class="text_pole" value="${ctx.data.held.primary}"></label>`);
            host.find('input').on('input', (e) => { ctx.data.held.primary = e.target.value; });
        },
    }],
});
```

**Link two characters.** Use `cardTab.onSave` to update the other one with `setExtData` (see the Relationships extension's "both directions").

---

## 7. Compatibility promises

- With no sister extensions registered, NPC Book behaves exactly as it does without this API.
- Existing members keep their meaning. New members are added with a higher `apiVersion`.
- A sister extension that throws is skipped and logged. It never stops NPC Book's own processing.

---

## 8. Checklist for a new sister extension

1. Pick a stable `id`. It becomes the data key and can't change later without migrating data.
2. Use the ready pattern from section 1.
3. Give `defaultData()` and make your renderers tolerate missing fields (older saved data).
4. Tell the AI exactly which keys to write (`instructions`), and claim them in `entryKeys`.
5. Escape everything you put into HTML (`util.esc`) or XML (`util.xa` / `util.xt`).
6. Set `loading_order` above 100 in your manifest (NPC Book uses 100). The ready pattern works either way.

---

## 9. Version history

| apiVersion | Added |
|---|---|
| 5 | `registerExtension` with `cardTab`, `personaSheet`, `sceneXml`, `instructions`, `fromTracker`, `sceneButton`; scene/library getters; `npcbook:message`. |
| 6 | `onTrackerEntry`, `transformEntry`, `entryKeys`, `placeholders`, `transformInstructions`, `transformScene`, `unregisterExtension`, `getExtData`, `setExtData`, `getUser`, `refreshPrompts`. `sheetLabel` and the icon options are now documented. |
| 7 | Wardrobe and Relationships moved out of NPC Book into sister extensions. Added `outfitCatalog`, `onInstanceCreate`, `cardTab`/`personaSheet` `onSave`, render `ctx.id`/`scope`/`subject`, `sceneXmlAlways`, `sceneXml` `scene`/`sceneIds`, `onTrackerEntry` `scene`/`user`, `getChatScene`, `getPromptScene`, `getSettings`, `openSheet`, `util` additions, `clothing`, `ui`. Outfits are self-contained items (any clothing). |
| 8 | `chatTab`: a `cardTab` can also be a tab in a chat NPC's popover. Wardrobe and Relationships use it. |
| 9 | `modalButton` (NPC Book window header) and `templateLibrary` (extension card stores, e.g. a Bestiary; ids unique across all libraries; new characters can be claimed by a library). API: `getAnyTemplate`, `getAllTemplates`, `isIdTaken`, `uniqueTemplateId`, `libraryOf`, `addToScene`, `removeFromScene`, `getCardTabs`, `closeLibrary`, `refreshModalButtons`. `resolveNpc` also looks in extension libraries. |
| 10 | `sceneSide` and `isEnemy(ref)`: the scene bar shows friendly characters left and enemies right, with a divider. |
| 11 | `markDead(id)`; tracker entries with `"dead": true` remove the character from the scene for good (instance kept, marked dead). |
| 12 | `fields`: values placed in a card's root / Identity / Profile section, with position, type and prompt-return name; `getFields()`. |
| 13 | `sections` (new card sections, own prompt element), derived fields (`dependsOn` + `derive`), `getSections()`, `getFieldValue()`. |
| 14 | `sceneTabs`: extra tabs on the scene cards, for NPCs and for your own card. |
| 21 | `first: true` on a scene tab: before State, and the card opens on it. `lockedTraitsInState: false`: the extension's locked traits (`lockedTraits`) aren't repeated on the scene card's State tab (it shows them on its own tab). |
| 22 | Repeatable cards: `templateLibrary.repeatable` / card `repeatable: true` (several instances of one card in a scene), `addToScene(id, { another: true })` (one more, returns the new id), `isRepeatable(card)`. |
| 23 | `newNpcBlocked()`: an extension forbids making NPCs by hand for now. |
| 24 | `playCutscene({ title, prompt, text }) → Promise<string>`: opens a full-screen cutscene overlay narrated by the story LLM (or displaying static `text`) without writing into the chat; queued one at a time. The narration (shown, and resolved) has the `<npcs>` tracker block taken out and `<character_card id>` speaker tags removed (their text kept). |
| 25 | `util.downloadJson(obj, filename)`: save an object as a JSON file. |
| 26 | `onTrackerEntry` receives `text: { user, reply }` (the player's last message and the stripped reply text) for extensions that inspect story text alongside tracker entries. |
| 27 | `ttrpgRules`: the TTRPG Rules drawer is NPC Book's (`mountTemplates`, `rulesSection`, `librariesSection`, `tabSection`). `getPersonaIdentity()`: the persona's gender, sexuality and sexual experience. |
| 28 | `sceneButtons`: more than one scene-bar icon per extension. |
| 29 | `util.uploadImage(dataUrl, name, folder)` → `Promise<path>`: keep a picture on the server (under the user's images, in `folder`) and get its path; `util.readFileAsDataUrl(file)`. |
| 30 | The persona's identity (gender, sexuality, sexual experience) is a template, like an NPC card: set in Persona Management, copied by each chat's user, synced on request from the user card. `getPersonaIdentity()` gives this chat's user's; `getPersonaIdentity({ scope: 'persona' })` the persona's own. |
| 31 | `util.nameSimilarity(a, b)` → 0..1: how alike two names are (spelling variants, partial names, word order), the matching NPC Book uses for the LLM's characters. Sister extensions use it to match what the LLM wrote against their own libraries. |
| 32 | TTRPG templates are NPC Book's: one template for every TTRPG extension, picked at the top of the TTRPG Rules drawer per chat (no chat open: the default for new chats). `ttrpgRules.activeTemplateId()`, `listTemplates()`, `templateName(id)`, the `npcbook:ttrpg-template` event; `mountTemplates` shows the extension's rules for the template in use (no picker of its own; `onCopy`, `onDelete`). |
| 33 | `ttrpgRules` removed: the TTRPG Rules drawer and the TTRPG templates moved to NPC Book - TTRPG, which owns the RPG rules. |
| 34 | `createTemporary(def, { active?, type? })`: a temporary character (chat only, from a JSON card definition, `instance.temporary`). Greetings: a cast entry's `"temporary": { card }`, `"in_scene": false` for NPCs (in the chat, not in the scene) and `"type"`. A greeting's cast entries reach `onTrackerEntry` with `scene`, once every character of the block is in it (so a relationship can name a temporary character listed later). Main cast and support (`instance.cast`): a greeting's cast is `'main'` unless `"type": "support"`; every other character is support. Known NPCs lists only the main cast, as `NPC: ID: …, Name: …, Role: …`. A character out of the scene (main or support, not dead) whose name or role is in the last 4 messages gets its full `<char>` block (your `sceneXml` included) under `<mentioned_characters>` in `{{npcScene}}`. |
| 35 | Fields: `llm: false` (the card's own, never sent to or read from the AI) and `pick` / `display` / `pickIcon` (chosen with a button, e.g. from a library, not typed). `getSpeakerParts(text)`: a reply split into narration and speaker blocks, in order. |
| 36 | `util.uploadFile(blob, name, ext)` → `Promise<path>` and `util.deleteFile(path)`: keep files (e.g. TTS audio) on the server under the user's files, as `util.uploadImage` keeps pictures. |
| 37 | `fields` and `sections` are also drawn on a chat NPC's own card (the scene-bar popover's **Card** button), in the same format as the NPC Library card, read from and saved to that instance's `ext`. Before, that card showed only NPC Book's built-in fields. No change for extensions: fields already registered appear there. |
| 38 | The `age` Identity trait is a whole number of years, kept as its digits (`traits.age === "24"`; an ageless or ancient being `"99999"`). The card input takes only a whole number, and any other value, typed, written by the AI or imported, is not stored. Read it with `Number(traits.age)`. |
