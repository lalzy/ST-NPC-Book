// Cutscenes (API 24): another extension asks for a scene narrated on its own (Progression's milestones: a lich rises).
// It comes on top of everything (the chat, Combat Mode's screen…) and goes away when closed, leaving whatever was open
// as it was. The story LLM narrates it from the prompt given (with the chat as context: generateQuietPrompt); nothing is
// written to the chat. NPC Book never starts one by itself. One at a time: a second waits for the first to close.
import { ctx } from '../core/context.js';
import { esc } from '../core/utils.js';
import { extractTracker } from '../logic/trackerParse.js';
import { speakerParts } from '../speakers/turnFormatter.js';

let queue = Promise.resolve();

/** The narration for a prompt: the story LLM with the chat as context (generateRaw without it). */
async function narrate(prompt) {
    const c = ctx();
    if (typeof c.generateQuietPrompt === 'function') return String(await c.generateQuietPrompt({ quietPrompt: prompt, skipWIAN: false }) ?? '');
    if (typeof c.generateRaw === 'function') return String(await c.generateRaw({ prompt }) ?? '');
    throw new Error('no LLM to narrate it');
}

/**
 * The narration as the cutscene shows it: the story LLM writes it with the chat's system prompt, so it may end with the
 * <npcs> tracker block (or a bare tracker array) and wrap parts in <character_card id> speaker blocks: the tracker is left out and
 * the speaker blocks' text kept, without the tags.
 */
export const sceneText = (text) => speakerParts(extractTracker(text).cleaned).map(p => p.text).join('\n\n');

const paragraphs = (text) => String(text ?? '').trim().split(/\n\s*\n/).map(p => `<p>${esc(p.trim()).replace(/\n/g, '<br>')}</p>`).join('');

/** One cutscene: the overlay, the narration, closed by the person. Resolves the text ('' when it failed). */
function show({ title = '', prompt = '', text = '' } = {}) {
    return new Promise((resolve) => {
        const el = document.createElement('div');
        el.className = 'npcb-cutscene';
        el.setAttribute('role', 'dialog');
        el.setAttribute('aria-modal', 'true');
        el.innerHTML = `
            <div class="npcb-cs-box">
                ${title ? `<h3 class="npcb-cs-title">${esc(title)}</h3>` : ''}
                <div class="npcb-cs-text"><div class="npcb-cs-wait"><i class="fa-solid fa-spinner fa-spin"></i></div></div>
                <div class="menu_button npcb-cs-close" title="Back to where you were">Close</div>
            </div>`;
        document.body.append(el);
        let done = '';
        const close = () => { el.remove(); document.removeEventListener('keydown', onKey, true); resolve(done); };
        const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
        el.querySelector('.npcb-cs-close').addEventListener('click', close);
        document.addEventListener('keydown', onKey, true);
        const body = el.querySelector('.npcb-cs-text');
        (text ? Promise.resolve(text) : narrate(prompt)).then((t) => {
            done = sceneText(t).trim();
            body.innerHTML = done ? paragraphs(done) : '<p class="npcb-dim">(nothing was narrated)</p>';
        }).catch((e) => {
            console.warn('[NPC Book] cutscene narration failed', e);
            body.innerHTML = `<p class="npcb-warn">The cutscene could not be narrated: ${esc(e?.message || e)}</p>`;
        });
    });
}

/**
 * Play a cutscene: { title, prompt (what the LLM narrates), text (narrate nothing: show this) }. Resolves with the
 * narration once the person closes it. Queued after any cutscene still open.
 */
export function playCutscene(opts = {}) {
    const run = queue.then(() => show(opts));
    queue = run.catch(() => '');
    return run;
}
