// Message formatter hooks that turn <character_card id> speaker blocks into speaker cards.

import { ctx } from '../core/context.js';
import { xa } from '../core/utils.js';
import { SPEAKER_TAG } from '../logic/speakerTag.js';

/*
 * Speaker blocks: the LLM wraps each character's part of a reply in <character_card id="ID">...</character_card>.
 * Through SillyTavern's message formatter each block becomes a card around the rendered Markdown:
 *   <div data-npcb-turn="ID"><div data-npcb-ava></div><div data-npcb-body>…</div></div>
 * Inline backtick inner thoughts (`like this`) inside speaker blocks become:
 *   <span data-npcb-thought>like this</span>
 * Both are swapped for plain-text markers before Markdown runs (so the content inside is formatted normally and
 * backticks don't turn into inline <code> pills), and the markers are turned into HTML afterwards. The stored message
 * keeps the original tags and backticks.
 */
// Extra attributes a model may wrongly add after the id are ignored here (the tracker also strips them from the message).
const TURN_OPEN_RE = new RegExp(`<${SPEAKER_TAG}\\s+id\\s*=\\s*["']?([^"'>\\s]+)["']?(?:\\s+[\\w-]+\\s*=\\s*(?:"[^"]*"|'[^']*'|[^\\s"'>]+))*\\s*>`, 'gi');
const TURN_CLOSE_RE = new RegExp(`<\\/${SPEAKER_TAG}\\s*>`, 'gi');
const TAG_TAIL_RE = /<\/?(\w+)(\s[^>]*)?$/; // a tag cut off at the very end (still streaming)
/** Drop a half-streamed speaker tag at the very end: "<char", "</character_ca", "<character_card id=\"a". */
const dropPartialTag = (mes) => mes.replace(TAG_TAIL_RE, (m, name, attrs) => {
    const n = name.toLowerCase();
    return (attrs ? n === SPEAKER_TAG : SPEAKER_TAG.startsWith(n)) ? '' : m;
});
const TURN_CONTENT_RE = /(XNPCBO[0-9a-f]+X)([\s\S]*?)(?=XNPCBCX|XNPCBO[0-9a-f]+X|$)/g;
const THOUGHT_RE = /(```[\s\S]*?```)|(?<!`)`([^`\r\n]*[^\s`\r\n][^`\r\n]*)`(?!`)/g;
const THOUGHT_OPEN = 'XNPCBT1X';
const THOUGHT_CLOSE = 'XNPCBT0X';
const toHex = (str) => Array.from(new TextEncoder().encode(str), b => b.toString(16).padStart(2, '0')).join('');
const fromHex = (hex) => new TextDecoder().decode(new Uint8Array(hex.match(/../g).map(x => parseInt(x, 16))));
const turnDiv = (hex) => `<div data-npcb-turn="${xa(fromHex(hex))}"><div data-npcb-ava></div><div data-npcb-body>`;
const TURN_END = '</div></div>';

/**
 * A reply split into its parts, in order (API 35): [{ speaker, text }], speaker = the id of a <character_card id> speaker block,
 * or null for narration outside the blocks. The <npcs> tracker block is left out; the text is otherwise as written
 * (Markdown untouched). Parts with no text are left out.
 */
export function speakerParts(mes) {
    const src = String(mes ?? '').replace(/<npcs\b[^>]*>[\s\S]*?(?:<\/npcs>|$)/gi, '');
    const out = [];
    const push = (text, speaker) => { if (text.trim()) out.push({ speaker, text: text.trim() }); };
    let speaker = null;
    let at = 0;
    for (const m of src.matchAll(new RegExp(`${TURN_OPEN_RE.source}|${TURN_CLOSE_RE.source}`, 'gi'))) {
        push(src.slice(at, m.index), speaker);
        speaker = m[1] ?? null;
        at = m.index + m[0].length;
    }
    push(src.slice(at), speaker);
    return out;
}

export function formatTurnsBeforeMarkdown(mes) {
    const marked = dropPartialTag(mes)
        .replace(TURN_OPEN_RE, (_, id) => `\n\nXNPCBO${toHex(id)}X\n\n`)
        .replace(TURN_CLOSE_RE, '\n\nXNPCBCX\n\n');
    if (!marked.includes('XNPCBO')) return marked;
    return marked.replace(TURN_CONTENT_RE, (_, open, body) =>
        open + body.replace(THOUGHT_RE, (m, fence, thought) => fence ?? `${THOUGHT_OPEN}${thought}${THOUGHT_CLOSE}`));
}

export function formatTurnsAfterMarkdown(html) {
    if (!html.includes('XNPCB')) return html;
    return html
        .replace(/<p>\s*XNPCBO([0-9a-f]+)X\s*<\/p>/g, (_, h) => turnDiv(h))
        .replace(/<p>\s*XNPCBCX\s*<\/p>/g, TURN_END)
        .replace(/XNPCBO([0-9a-f]+)X/g, (_, h) => turnDiv(h))
        .replace(/XNPCBCX/g, TURN_END)
        .replace(/XNPCBT1X/g, '<span data-npcb-thought>')
        .replace(/XNPCBT0X/g, '</span>');
}

export function registerTurnFormatter() {
    const mf = ctx().messageFormatter;
    if (!mf?.addHook) {
        console.warn('[NPC Book] this SillyTavern version has no message formatter; <character_card> speaker blocks are not rendered.');
        return;
    }
    mf.addHook((mes, info) => {
        if (info.isUser || info.isReasoning) return mes;
        return formatTurnsBeforeMarkdown(mes);
    }, { stage: mf.stage.BEFORE_REGEX, order: mf.order.EARLY });
    mf.addHook((html) => formatTurnsAfterMarkdown(html), { stage: mf.stage.AFTER_MARKDOWN, order: mf.order.LATE });
}
