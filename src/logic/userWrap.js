// The user's own message wrapped as a speaker block (scene bar toggle, ui/roster/rosterBar.js). Pure.
// The LLM mimics the user's turns: when they are not wrapped it forgets to wrap its own, so the user's turn is
// written the same way the LLM is asked to write its characters' parts.

export const USER_SPEAKER_ID = 'user';

const WRAPPED_RE = new RegExp(`^\\s*<npc\\s+id\\s*=\\s*["']?${USER_SPEAKER_ID}["']?\\s*>[\\s\\S]*<\\/npc\\s*>\\s*$`, 'i');

/** `<npc id="user">{text}</npc>`. Empty text, or text that already is one such block, is returned as it is. */
export function wrapUserMessage(text) {
    const t = String(text ?? '');
    if (!t.trim() || WRAPPED_RE.test(t)) return t;
    return `<npc id="${USER_SPEAKER_ID}">${t}</npc>`;
}
