// ─────────────────────────────────────────────────────────────────────────────
// Example 9: your fields on a chat NPC's Card
//
// Adds one field, "Mood note", to every NPC card. Needs NPC Book API 37.
//
// It shows up in two places, with no extra code:
//   1. the NPC Library card (the template)
//   2. a chat NPC's own Card: click the NPC in the scene bar, then "Card".
//      Edits there change this chat's copy only, never the library card.
//
// That is the whole hook: register a field (or a section with fields) and
// both cards draw it in the same place.
//
// To try it: copy this folder to SillyTavern/data/<your-user>/extensions/
// and reload SillyTavern. Start a chat with an NPC in it and open its Card.
// ─────────────────────────────────────────────────────────────────────────────

function register(api) {
    api.registerExtension({
        id: 'ex9_mood',
        fields: [{ name: 'Mood note' }],
    });
}

// Boilerplate, copy as-is into every extension: NPC Book may load before or
// after you, so either use it now or wait for its "ready" event.
if (window.NPCBook) register(window.NPCBook);
else document.addEventListener('npcbook:ready', (e) => register(e.detail), { once: true });
