// Tab switching for tabbed panes.

import { esc } from '../core/utils.js';

/** A tab head: its label, with the icon before it, or only the icon (label as tooltip) when iconOnly is set (API 19). */
export function tabHeadHtml(key, { label = '', icon = '', iconOnly = false, active = false } = {}) {
    const ic = icon ? `<i class="fa-solid ${esc(icon)}"></i>` : '';
    const body = iconOnly && ic ? ic : `${ic ? `${ic} ` : ''}${esc(label)}`;
    return `<div class="npcb-tab${active ? ' active' : ''}" data-tab="${esc(key)}"${iconOnly && ic ? ` title="${esc(label)}" aria-label="${esc(label)}"` : ''}>${body}</div>`;
}

export function bindTabs(root) {
    root.off('click.tabs').on('click.tabs', '.npcb-tab', (e) => {
        const tab = $(e.currentTarget);
        const bar = tab.closest('.npcb-tabs');
        bar.find('.npcb-tab').removeClass('active');
        tab.addClass('active');
        const scope = bar.parent();
        scope.children('.npcb-tabpane').hide();
        scope.children(`.npcb-tabpane[data-pane="${tab.data('tab')}"]`).show();
    });
}
