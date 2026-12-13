// Import a SillyTavern character card into the NPC Library editor (with optional LLM field extraction & slot mapping).

import { ctx } from '../../core/context.js';
import { newNpcBlock } from '../../core/extHooks.js';
import { fieldKey, fieldsFromEntry, identityFieldPrompts, mergeFieldValues } from '../../core/fields.js';
import { lib, settings } from '../../core/settings.js';
import { esc } from '../../core/utils.js';
import { buildStImportPrompt, extractStCardText, parseStImportJson, parseStImportResult, rawStCardToDraft } from '../../logic/stCardImport.js';
import { normalize } from '../../logic/text.js';
import { selectTemplate } from './editor.js';
import { libState } from './state.js';

/** Open a picker of SillyTavern character cards, convert the chosen one, and load it as a new draft in the editor. */
export async function openStCardImporter() {
    const why = newNpcBlock();
    if (why) { toastr.warning(why, 'NPC Book'); return; }

    const c = ctx();
    const chars = (c.characters || [])
        .map((ch, idx) => ({ ch, idx, info: extractStCardText(ch) }))
        .filter(x => x.info.name)
        .sort((a, b) => a.info.name.localeCompare(b.info.name));

    if (!chars.length) {
        toastr.info('No SillyTavern character cards found.', 'NPC Book');
        return;
    }

    let useLlm = true;
    let usePortrait = true;
    let chosen = null;

    const box = $(`<div class="npcb-match">
        <div class="npcb-match-head">Pick a SillyTavern character card to import into the NPC Book editor.</div>
        <input type="search" class="text_pole npcb-st-filter" placeholder="Filter characters…">
        <div class="npcb-row">
            <label class="checkbox_label"><input type="checkbox" class="npcb-st-llm" checked> Use LLM to split fields, strip duplicates &amp; map outfit slots</label>
            <label class="checkbox_label"><input type="checkbox" class="npcb-st-portrait" checked> Import portrait</label>
        </div>
        <div class="npcb-match-list npcb-st-list"></div>
    </div>`);

    const popup = new c.Popup(box, c.POPUP_TYPE.TEXT, '', {
        wide: true,
        large: true,
        allowVerticalScrolling: true,
        okButton: false,
        cancelButton: 'Cancel',
    });

    const drawList = () => {
        const q = normalize(box.find('.npcb-st-filter').val());
        const list = chars.filter(x => !q || normalize(x.info.name).includes(q) || normalize(x.info.description).includes(q)).slice(0, 300);
        if (!list.length) {
            box.find('.npcb-st-list').html('<div class="npcb-empty">No matching characters.</div>');
            return;
        }
        box.find('.npcb-st-list').html(list.map(({ ch, idx, info }) => {
            const thumb = info.avatar ? c.getThumbnailUrl('avatar', info.avatar) : '';
            const ava = thumb
                ? `<img class="npcb-ava" loading="lazy" src="${esc(thumb)}">`
                : `<div class="npcb-ava npcb-ava-fallback">${esc(info.name.slice(0, 2).toUpperCase())}</div>`;
            const preview = info.description || info.personality || '';
            return `<div class="npcb-match-card npcb-st-item" data-idx="${idx}">
                ${ava}
                <div class="npcb-match-text">
                    <b>${esc(info.name)}</b>
                    ${preview ? `<div class="npcb-match-desc">${esc(preview.slice(0, 220))}</div>` : ''}
                </div>
            </div>`;
        }).join(''));
    };

    box.on('input', '.npcb-st-filter', drawList);
    box.on('change', '.npcb-st-llm', (e) => { useLlm = e.target.checked; });
    box.on('change', '.npcb-st-portrait', (e) => { usePortrait = e.target.checked; });
    box.on('click', '.npcb-st-item', (e) => {
        const idx = Number($(e.currentTarget).data('idx'));
        chosen = chars.find(x => x.idx === idx)?.ch ?? null;
        popup.complete(c.POPUP_RESULT.AFFIRMATIVE);
    });

    drawList();
    await popup.show();
    if (!chosen) return;

    const info = extractStCardText(chosen);
    const portraitUrl = usePortrait && info.avatar ? `/characters/${encodeURIComponent(info.avatar)}` : '';
    const folder = (libState.selected && lib()[libState.selected]?.folder) || '';
    libState.newFolder = folder;

    if (!useLlm) {
        const draft = { ...rawStCardToDraft(chosen), portrait: portraitUrl, folder };
        selectTemplate(null, true, 'card', draft);
        toastr.success(`Loaded "${draft.name}" into the editor. Press Save to keep it.`, 'NPC Book');
        return;
    }

    const ed = $('#npcb_library .npcb-lib-editor');
    let cancelled = false;
    ed.html(`<div class="npcb-empty" style="display:flex;flex-direction:column;align-items:center;gap:10px;padding:32px 12px;">
        <i class="fa-solid fa-spinner fa-spin fa-2x"></i>
        <div>Importing <b>${esc(info.name)}</b> with LLM (splitting fields, stripping duplicates &amp; mapping outfit slots)…</div>
        <div class="menu_button npcb-st-cancel"><i class="fa-solid fa-stop"></i> Cancel</div>
    </div>`);
    ed.one('click', '.npcb-st-cancel', () => {
        cancelled = true;
        try { c.stopGeneration?.(); } catch { /* ignore */ }
        selectTemplate(libState.selected, false);
        toastr.info('ST card import cancelled.', 'NPC Book');
    });

    try {
        const s = settings();
        const baseKeys = s.traitKeys.length ? s.traitKeys : ['race', 'age', 'gender', 'role'];
        const allKeys = [...baseKeys, ...identityFieldPrompts().filter(k => !baseKeys.some(b => fieldKey(b) === fieldKey(k)))];
        const opts = { traitKeys: allKeys, conditions: s.conditions, promptTemplate: s.stImportPrompt };
        const { systemPrompt, prompt } = buildStImportPrompt(chosen, opts);
        const answer = await c.generateRaw({ systemPrompt, prompt });
        if (cancelled) return;
        const json = parseStImportJson(answer);
        const ext = mergeFieldValues({}, fieldsFromEntry(json));
        const draft = { ...parseStImportResult(json, chosen, { traitKeys: baseKeys, conditions: s.conditions }), portrait: portraitUrl, folder, ext };
        selectTemplate(null, true, 'card', draft);
        const itemsNote = draft.outfit.length ? ` (${draft.outfit.length} outfit item${draft.outfit.length === 1 ? '' : 's'})` : '';
        toastr.success(`Imported "${draft.name}"${itemsNote}. Review Card & Outfit tabs, then press Save.`, 'NPC Book');
    } catch (err) {
        if (cancelled) return;
        console.warn('[NPC Book] ST card LLM import failed', err);
        toastr.error(`ST card import failed: ${err?.message || err}. Loading raw card instead.`, 'NPC Book');
        const draft = { ...rawStCardToDraft(chosen), portrait: portraitUrl, folder };
        selectTemplate(null, true, 'card', draft);
    }
}
