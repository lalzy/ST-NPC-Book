// SillyTavern event wiring: generation, chat, message and persona events, plus global popover / Escape handling.

import { ctx } from './core/context.js';
import { runtime } from './core/runtime.js';
import { settings } from './core/settings.js';
import { wrapUserMessage } from './logic/userWrap.js';
import { updateAutoInjection } from './prompt/injection.js';
import { renderPmStatus } from './prompt/promptManager.js';
import { decorateAll } from './speakers/decorate.js';
import { onGenerationStarted, onUserMessageAdded, processLastMessage } from './tracking/generation.js';
import { processGreetings } from './tracking/greetings.js';
import { renderLibraryList } from './ui/library/libraryList.js';
import { closeLibrary } from './ui/library/modal.js';
import { closePopovers } from './ui/popover.js';
import { renderRoster } from './ui/roster/rosterBar.js';

export function registerEventHandlers() {
    const { eventSource, eventTypes } = ctx();
    eventSource.on(eventTypes.GENERATION_STARTED, onGenerationStarted);
    eventSource.on(eventTypes.MESSAGE_SENT, wrapSentUserMessage);
    if (eventTypes.USER_MESSAGE_RENDERED) eventSource.on(eventTypes.USER_MESSAGE_RENDERED, onUserMessageAdded);
    eventSource.on(eventTypes.MESSAGE_RECEIVED, (id, type) => { if (type === 'first_message') processGreetings(); else processLastMessage(); });
    const finish = () => setTimeout(() => processLastMessage(), 0);
    eventSource.on(eventTypes.GENERATION_ENDED, finish);
    eventSource.on(eventTypes.GENERATION_STOPPED, finish);
    eventSource.on(eventTypes.CHAT_CHANGED, () => { runtime.genCtx = null; closePopovers(); renderRoster(); renderLibraryList(); updateAutoInjection(); processGreetings(); setTimeout(decorateAll, 300); });
    eventSource.on(eventTypes.MESSAGE_EDITED, (id) => { const m = ctx().chat?.[id]; if (m && !m.is_user && (ctx().chat.slice(0, id).every(x => !x.is_user))) processGreetings(); });
    eventSource.on(eventTypes.MORE_MESSAGES_LOADED, () => setTimeout(decorateAll, 100));
    for (const ev of [eventTypes.MESSAGE_SWIPED, eventTypes.MESSAGE_DELETED, eventTypes.MESSAGE_EDITED]) {
        eventSource.on(ev, () => { renderRoster(); updateAutoInjection(); });
    }
    eventSource.on(eventTypes.SETTINGS_UPDATED, renderPmStatus);
    eventSource.on(eventTypes.PERSONA_CHANGED, () => { closePopovers(); renderRoster(); });
    // Clicks inside a popup opened from a popover (e.g. the relationship view) keep that popover open.
    $(document).on('click', (e) => { if (!$(e.target).closest('.npcb-popover, dialog.popup, .popup').length) closePopovers(); });
    $(document).on('keydown', (e) => { if (e.key === 'Escape') { closePopovers(); closeLibrary(); } });
}

/** Scene bar wrap toggle: the user's message, as it is sent (before it is rendered or saved), becomes <character_card id="user">…</character_card>. */
function wrapSentUserMessage(id) {
    const s = settings();
    if (!s.enabled || !s.trackUser || !s.wrapUser) return;
    const msg = ctx().chat?.[id];
    if (!msg?.is_user) return;
    msg.mes = wrapUserMessage(msg.mes);
}
