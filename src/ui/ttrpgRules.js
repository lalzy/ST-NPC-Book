// TTRPG Rules: the "TTRPG Rules" drawer in Extensions, owned by NPC Book and offered to sister extensions through
// window.NPCBook.ttrpgRules (API 27). Sister extensions never carry a copy of it: they add their parts through the API.
//
// The drawer is a settings panel of its own (not inside any extension's drawer). At its top, the template bar: which
// TTRPG template (ruleset) is in use, for every extension at once (API 32): this chat's, or with no chat open the
// default for new chats; + makes a new template (empty in every extension), Copy one with every extension's rules of
// the template in use, Rename and Delete (not for Core, built in and read-only). The registry is NPC Book's
// (logic/ttrpgTemplates.js). Then tabs: Rules (each extension's rules for the template in use, a collapsible section
// each), Libraries (each extension's libraries, with Reset all to default) and any tab an extension adds with
// tabSection (such as Travel's Locations). The rules and libraries stay each extension's own: the drawer only hosts
// them.
//
// An extension's rules block (mountTemplates) shows its rules for the template in use, as JSON: Core's read-only
// (its built-in), any other's editable: Save writes them back into that template, in the extension's own store,
// { items: { [template id]: { rules, updatedAt } } }, which it keeps in its settings. A template it has no rules for
// is empty ({}). Its other built-ins are presets: "Start from" puts one in the box. Import puts a .json file in the
// box; Export downloads the box.
import { ctx, hasChat, meta } from '../core/context.js';
import { settings, save } from '../core/settings.js';
import { CORE_TEMPLATE, emptyRegistry, fixRegistry, templateList, templateName, activeId, nameError, addTemplate, renameTemplate, removeTemplate, slugId } from '../logic/ttrpgTemplates.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const copy = (o) => JSON.parse(JSON.stringify(o ?? {}));
const pretty = (o) => JSON.stringify(o ?? {}, null, 2);
const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

const btn = (act, icon, label, { title = '', cls = '', off = false, iconOnly = false } = {}) =>
    `<div class="menu_button${cls ? ` ${cls}` : ''}${off ? ' rtpl-off' : ''}" data-rt="${act}" role="button" tabindex="0" title="${esc(title || label)}" aria-label="${esc(label)}"><i class="fa-solid ${icon}"></i>${iconOnly ? '' : ` ${esc(label)}`}</div>`;

const PANEL_ID = 'ttrpg_rules';
const VIEWS = [{ id: 'rules', label: 'Rules', icon: 'fa-scroll' }, { id: 'libraries', label: 'Libraries', icon: 'fa-book' }];

/** The libraries' resets, by extension id ({ label, reset() }): Libraries → Reset all to default runs each. */
const resetMap = new Map();
const resets = () => resetMap;

/**
 * The "TTRPG Rules" drawer in Extensions, made the first time an extension adds to it: Rules (every loaded extension's
 * rules templates, a collapsible section each), Libraries (every extension's libraries, a section each, with Reset all
 * to default), then the tabs extensions add (tabSection).
 */
function rulesPanel() {
    let panel = document.getElementById(PANEL_ID);
    if (panel) return panel;
    const host = document.getElementById('extensions_settings2') || document.getElementById('extensions_settings');
    host.insertAdjacentHTML('beforeend', `
      <div id="${PANEL_ID}" class="inline-drawer">
        <div class="inline-drawer-toggle inline-drawer-header">
          <b><i class="fa-solid fa-users-viewfinder"></i> TTRPG Rules</b>
          <div class="inline-drawer-icon fa-solid fa-circle-chevron-down down"></div>
        </div>
        <div class="inline-drawer-content">
          <small>The rules and libraries of every loaded TTRPG extension, for the template in use. Every extension follows the template picked here; each keeps its own rules (and libraries) for every template; the rest of its settings stay in its own drawer.</small>
          <div class="rtpl rtpl-bar"></div>
          <div class="rtpl-tabs" role="tablist">${VIEWS.map((v, n) => `<div class="menu_button rtpl-tab${n ? '' : ' active'}" role="tab" data-view="${v.id}"><i class="fa-solid ${v.icon}"></i> ${v.label}</div>`).join('')}</div>
          ${VIEWS.map((v, n) => `<div class="rtpl-view${n ? '' : ' active'}" data-view="${v.id}">${v.id === 'libraries' ? `
            <div class="rtpl-libbar"><small>Every library of every extension, for the template in use.</small>
              <div class="menu_button rtpl-resetall" role="button" tabindex="0" title="Put every library back to the template's defaults"><i class="fa-solid fa-rotate-left"></i> Reset all to default</div></div>
            <div class="rtpl-libnone"><small>No extension has libraries.</small></div>` : ''}<div class="rtpl-secs"></div></div>`).join('')}
        </div>
      </div>`);
    panel = document.getElementById(PANEL_ID);
    panel.addEventListener('click', (e) => {
        const tab = e.target.closest('.rtpl-tab');
        if (tab && panel.contains(tab)) {
            for (const el of panel.querySelectorAll('.rtpl-tab, .rtpl-view')) el.classList.toggle('active', el.dataset.view === tab.dataset.view);
            return;
        }
        if (e.target.closest('.rtpl-resetall')) resetAllLibraries();
    });
    bindBar(panel.querySelector('.rtpl-bar'));
    const c = ctx();
    c.eventSource?.on?.(c.event_types?.CHAT_CHANGED, onChatChanged);
    return panel;
}

/** One extension's section in a view of the drawer: section = { id, label, icon, order } (sorted by order). */
function viewSection(view, section) {
    const panel = rulesPanel();
    const secs = panel.querySelector(`.rtpl-view[data-view="${view}"] .rtpl-secs`);
    const id = section.id;
    const old = secs.querySelector(`.rtpl-sec[data-ext="${id}"] > .rtpl-pane`);
    if (old) return old;
    const order = String(Number(section.order) || 0);
    const sec = document.createElement('details');
    sec.className = 'rtpl-sec';
    sec.dataset.ext = id;
    sec.dataset.order = order;
    sec.innerHTML = `<summary><i class="fa-solid ${esc(section.icon || 'fa-scroll')}"></i> <b>${esc(section.label || id)}</b></summary><div class="rtpl-pane" data-ext="${esc(id)}"></div>`;
    const next = [...secs.children].find(t => Number(t.dataset.order) > Number(order));
    secs.insertBefore(sec, next || null);
    if (view === 'libraries') panel.querySelector('.rtpl-libnone')?.remove();
    return sec.querySelector('.rtpl-pane');
}

/** A tab of the drawer after Rules, Libraries and the tabs added before it: view = { id, label, icon }. Made once. */
function extraView(view) {
    const panel = rulesPanel();
    if (panel.querySelector(`.rtpl-view[data-view="${view.id}"]`)) return;
    panel.querySelector('.rtpl-tabs').insertAdjacentHTML('beforeend',
        `<div class="menu_button rtpl-tab" role="tab" data-view="${esc(view.id)}"><i class="fa-solid ${esc(view.icon || 'fa-scroll')}"></i> ${esc(view.label || view.id)}</div>`);
    const last = [...panel.querySelectorAll('.rtpl-view')].pop();
    last.insertAdjacentHTML('afterend', `<div class="rtpl-view" data-view="${esc(view.id)}"><div class="rtpl-secs"></div></div>`);
}

/**
 * The extension's section of a tab of its own (view = { id, label, icon }; the tab is made when missing). Several
 * extensions may share one tab by its id. Returns the section's pane (an element) to fill.
 */
export function tabSection(view, section) {
    extraView(view);
    return viewSection(view.id, section);
}

/** The extension's section of the Rules tab (its rules templates). Returns its pane (an element) to fill. */
export const rulesSection = (section) => viewSection('rules', section);

/**
 * The extension's section of the Libraries tab: where its libraries go. `reset`: optional { label, reset() } that
 * Reset all to default runs (every library of the extension back to its rules template's defaults). Returns the pane.
 */
export function librariesSection(section, reset = null) {
    const pane = viewSection('libraries', section);
    if (reset && typeof reset.reset === 'function') resets().set(section.id, { label: String(reset.label || section.label || section.id), reset: reset.reset });
    return pane;
}

/** Libraries → Reset all to default: one warning, then every extension's libraries go back to their defaults. */
async function resetAllLibraries() {
    const all = [...resets().values()];
    if (!all.length) return;
    const c = SillyTavern.getContext();
    const ok = await c.callGenericPopup(`<h3>Reset all libraries to default?</h3>
      <p>Every library below goes back to the defaults of the rules template in use. Entries you made or changed in them are gone (export a library first to keep a copy).</p>
      <ul>${all.map(r => `<li>${esc(r.label)}</li>`).join('')}</ul>`, c.POPUP_TYPE.CONFIRM, '', { okButton: 'Yes, reset all', cancelButton: 'Cancel' });
    if (!ok) return;
    const done = [];
    for (const r of all) {
        try { await r.reset(); done.push(r.label); } catch (e) { console.error(`[TTRPG Rules] ${r.label}: reset failed`, e); globalThis.toastr?.error?.(`${r.label}: reset failed (${e.message})`, 'TTRPG Rules'); }
    }
    if (done.length) globalThis.toastr?.success?.(`Reset to default: ${done.join(', ')}.`, 'TTRPG Rules');
}


// ── the template in use: NPC Book's registry, this chat's choice, and the extensions that follow it ──

/** NPC Book's template registry (logic/ttrpgTemplates.js), in its settings. */
function registry() {
    const s = settings();
    if (!isObj(s.ttrpgTemplates)) s.ttrpgTemplates = emptyRegistry();
    return fixRegistry(s.ttrpgTemplates);
}

/** The open chat's choice (null: no chat, or none). */
const chatChoice = () => (hasChat() ? (meta()?.ttrpgTemplate ?? null) : null);

/** The id of the template in use: this chat's, else the default for new chats. */
export const activeTemplateId = () => activeId(registry(), chatChoice());

/** Every template: [{ id, name, builtIn }], Core first. */
export const listTemplates = () => templateList(registry());

/** The name of template id ('' when there is none). */
export const nameOfTemplate = (id) => templateName(registry(), id);

/** The rules blocks the extensions mounted (mountTemplates): each follows the template in use. */
const blocks = [];

/** The template in use changed (picked, made, deleted, another chat): every block puts it in use, and the page hears it. */
function announce() {
    const id = activeTemplateId();
    for (const b of blocks) b.follow(id);
    renderBar();
    document.dispatchEvent(new CustomEvent('npcbook:ttrpg-template', { detail: { id, name: nameOfTemplate(id) } }));
}

/** Use template id: in the open chat, or with none the default for new chats. */
function useTemplate(id) {
    if (hasChat()) {
        meta().ttrpgTemplate = id;
        ctx().saveMetadataDebounced?.();
    } else {
        registry().default = id;
        save();
    }
    announce();
}

/** Another chat opened: a chat that never picked one starts with the default for new chats; every block follows it. */
function onChatChanged() {
    if (hasChat() && !meta()?.ttrpgTemplate) {
        meta().ttrpgTemplate = activeId(registry(), null);
        ctx().saveMetadataDebounced?.();
    }
    announce();
}

let barMode = ''; // '' | 'new' | 'copy' | 'ren' | 'del'
let barMsg = null;

/** The template bar: Template in this chat (for new chats with no chat open) [list] + Copy Rename Delete. */
function renderBar() {
    const bar = document.querySelector(`#${PANEL_ID} .rtpl-bar`);
    if (!bar) return;
    const id = activeTemplateId();
    const list = listTemplates();
    const cur = list.find(t => t.id === id);
    const naming = barMode === 'new' || barMode === 'copy' || barMode === 'ren';
    bar.innerHTML = `
      <label class="rtpl-barlabel" for="rtpl_tpl_sel"><b>${hasChat() ? 'Template in this chat' : 'Template for new chats'}</b></label>
      <div class="rtpl-pick">
        <select id="rtpl_tpl_sel" class="text_pole" aria-label="TTRPG template">${list.map(t => `<option value="${esc(t.id)}"${t.id === id ? ' selected' : ''}>${esc(t.name)}${t.builtIn ? ' (built-in)' : ''}</option>`).join('')}</select>
        <div class="rtpl-icons">
          ${btn('tnew', 'fa-plus', 'New', { title: 'New template: empty in every extension', iconOnly: true })}
          ${btn('tcopy', 'fa-clone', 'Copy', { title: 'Copy this template: every extension\'s rules', iconOnly: true })}
          ${btn('tren', 'fa-pen', 'Rename', { title: cur.builtIn ? 'Core is built in: it can\'t be renamed' : 'Rename this template', iconOnly: true, off: cur.builtIn })}
          ${btn('tdel', 'fa-trash-can', 'Delete', { title: cur.builtIn ? 'Core is built in: it can\'t be deleted' : 'Delete this template', iconOnly: true, off: cur.builtIn })}
        </div>
      </div>
      ${naming ? `<div class="rtpl-inline"><input id="rtpl_tpl_name" class="text_pole" value="${esc(barMode === 'ren' ? cur.name : barMode === 'copy' ? `${cur.name} (copy)` : '')}" placeholder="Name, e.g. GURPS" aria-label="Template name">
        ${btn('tok', barMode === 'ren' ? 'fa-check' : 'fa-plus', barMode === 'ren' ? 'Rename' : 'Create', { cls: 'rtpl-pri' })}${btn('tcancel', 'fa-xmark', 'Cancel')}</div>` : ''}
      ${barMode === 'del' ? `<div class="rtpl-note danger"><span>Delete "${esc(cur.name)}" and every extension's rules for it? This can't be undone.</span><span>${btn('tcancel', 'fa-xmark', 'Keep')}${btn('tdelok', 'fa-trash-can', 'Delete', { cls: 'rtpl-pri' })}</span></div>` : ''}
      ${barMsg ? `<div class="rtpl-msgs"><div class="${barMsg.kind}">${esc(barMsg.t)}</div></div>` : ''}`;
    if (naming) { const n = bar.querySelector('#rtpl_tpl_name'); n.focus(); n.select(); }
}

/** Make, copy or rename from the name typed in the bar. */
function confirmBarName() {
    const reg = registry();
    const name = String(document.querySelector('#rtpl_tpl_name')?.value || '').trim();
    const from = activeTemplateId();
    const err = nameError(reg, name, barMode === 'ren' ? from : '');
    if (err) { barMsg = { kind: 'err', t: err }; renderBar(); return; }
    const mode = barMode;
    barMode = '';
    if (mode === 'ren') {
        renameTemplate(reg, from, name);
        save();
        barMsg = { kind: 'ok', t: `Renamed to "${name}".` };
        announce();
        return;
    }
    const id = addTemplate(reg, name);
    save();
    if (mode === 'copy') for (const b of blocks) b.copy(from, id);
    barMsg = { kind: 'ok', t: mode === 'copy' ? `Copied to "${name}": every extension's rules. It is in use now.` : `Made "${name}": empty in every extension until you give it rules. It is in use now.` };
    useTemplate(id);
}

function barAct(a) {
    barMsg = null;
    const id = activeTemplateId();
    const builtIn = id === CORE_TEMPLATE.id;
    if (a === 'tnew') barMode = 'new';
    else if (a === 'tcopy') barMode = 'copy';
    else if (a === 'tren' && !builtIn) barMode = 'ren';
    else if (a === 'tdel' && !builtIn) barMode = 'del';
    else if (a === 'tcancel') barMode = '';
    else if (a === 'tok') { confirmBarName(); return; }
    else if (a === 'tdelok' && !builtIn) {
        const name = nameOfTemplate(id);
        removeTemplate(registry(), id);
        save();
        for (const b of blocks) b.remove(id);
        if (hasChat()) { meta().ttrpgTemplate = activeId(registry(), null); ctx().saveMetadataDebounced?.(); }
        barMode = '';
        barMsg = { kind: 'ok', t: `Deleted "${name}". Now using "${nameOfTemplate(activeTemplateId())}".` };
        announce();
        return;
    }
    renderBar();
}

function bindBar(bar) {
    bar.addEventListener('click', (e) => {
        const b = e.target.closest('[data-rt]');
        if (b && !b.classList.contains('rtpl-off')) barAct(b.dataset.rt);
    });
    bar.addEventListener('keydown', (e) => {
        const b = e.target.closest?.('[data-rt]');
        if (b && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); if (!b.classList.contains('rtpl-off')) barAct(b.dataset.rt); return; }
        if (e.target.id === 'rtpl_tpl_name') {
            if (e.key === 'Enter') { e.preventDefault(); confirmBarName(); }
            if (e.key === 'Escape') { e.preventDefault(); barAct('tcancel'); }
        }
    });
    bar.addEventListener('change', (e) => {
        if (e.target.id !== 'rtpl_tpl_sel') return;
        barMode = '';
        barMsg = null;
        useTemplate(e.target.value);
    });
    renderBar();
}

/**
 * Mount the extension's rules block in its section of the TTRPG Rules drawer's Rules tab: its rules for the template in
 * use. Options:
 *   section     { id, label, icon, order } the extension's section of the Rules tab (see rulesSection)
 *   prefix      element id prefix, e.g. 'gc'
 *   title       heading (default 'Rules')
 *   intro       optional HTML from the extension's own code, shown under the heading
 *   builtIns    [{ id, name, rules }] read-only rules from the extension's code: the first is its Core rules (the Core
 *               template's), every one is a preset "Start from" puts in the box
 *   store()     the live { items: { [template id]: { rules, updatedAt } } } in the extension's settings
 *   save()      persist the settings
 *   apply(rules, id)  make these rules (of template id) the ones in use; called at once, and whenever the template in
 *               use changes or its rules are saved; may return a line of text to show
 *   validate(rules)   problems as text lines (shown as warnings; saving still works)
 *   exportName  file name start for Export (default 'rules')
 *   inherited(rules) / inheritedLabel  optional: the rules as they are used, missing keys filled in (read-only view)
 *   onCopy(fromId, toId)  optional: a template was copied (the rules are copied already): copy what else is the
 *               extension's for it (its libraries)
 *   onDelete(id)  optional: a template was deleted (its rules are gone already): drop what else is the extension's for it
 * Returns { refresh(), pane }: refresh redraws; pane is the extension's section of the Rules tab, for what belongs next
 * to its rules (its libraries go in librariesSection).
 */
export function mountRulesTemplates(opts) {
    const pane = rulesSection(opts.section);
    const o = { title: 'Rules', intro: '', validate: () => [], exportName: 'rules', ...opts };
    const p = o.prefix;
    const st = () => o.store();
    const items = () => { const s = st(); if (!isObj(s.items)) s.items = {}; return s.items; };
    /** The extension's rules of template id: Core's built-in, else its own for the template, else none. */
    const rulesOf = (id) => (id === CORE_TEMPLATE.id ? o.builtIns[0].rules : (isObj(items()[id]?.rules) ? items()[id].rules : {}));
    const cur = () => {
        const id = activeTemplateId();
        return { id, name: nameOfTemplate(id), rules: rulesOf(id), builtIn: id === CORE_TEMPLATE.id };
    };

    let edit = null; // text in the box when it differs from the template ('null' = untouched)
    let msgs = [];

    const text = () => edit ?? pretty(cur().rules);
    const dirty = () => edit !== null && edit !== pretty(cur().rules);
    const parsed = () => {
        try {
            const v = JSON.parse(text());
            return isObj(v) ? { v } : { err: 'The rules must be one JSON object: { … }' };
        } catch (e) { return { err: `Not valid JSON: ${e.message}` }; }
    };
    const say = (kind, t) => { msgs = [{ kind, t }]; };
    const applyRules = (id) => {
        const extra = o.apply(copy(rulesOf(id)), id);
        return extra ? ` ${extra}` : '';
    };

    const root = document.createElement('div');
    root.className = 'rtpl';
    root.id = `${p}_rt`;
    pane.appendChild(root);
    const $ = (id) => root.querySelector(`#${p}_rt_${id}`);

    function render() {
        const t = cur();
        root.innerHTML = `
          <div class="rtpl-head"><b>${esc(o.title)}</b><span class="rtpl-status" id="${p}_rt_status"></span></div>
          ${o.intro ? `<small class="rtpl-intro">${o.intro}</small>` : ''}
          ${t.builtIn
        ? '<div class="rtpl-note warn"><span>Core rules are built in and read-only. To change them, copy the template at the top of TTRPG Rules.</span></div>'
        : `<div class="rtpl-pick"><label for="${p}_rt_preset">Start from</label><select id="${p}_rt_preset" class="text_pole" aria-label="Start from"><option value="">(pick rules to put in the box)</option>${o.builtIns.map((b, n) => `<option value="${n}">${esc(b.name)}</option>`).join('')}</select></div>`}
          <textarea id="${p}_rt_json" class="text_pole rtpl-json" rows="14" spellcheck="false" aria-label="Rules JSON"${t.builtIn ? ' readonly' : ''}>${esc(text())}</textarea>
          <div class="rtpl-msgs" id="${p}_rt_msgs"></div>
          ${o.inherited ? `<details class="rtpl-inh"><summary>${esc(o.inheritedLabel || 'Every key, with what is filled in')}</summary><pre id="${p}_rt_inh" class="rtpl-json"></pre></details>` : ''}
          <div class="rtpl-foot">
            <div>${btn('imp', 'fa-file-import', 'Import', { title: 'Put a .json file in the box', off: t.builtIn })}${btn('exp', 'fa-file-export', 'Export', { title: 'Download these rules as .json' })}
              <input type="file" id="${p}_rt_file" accept=".json,application/json" hidden></div>
            <div><span id="${p}_rt_rev"></span><span id="${p}_rt_save"></span></div>
          </div>`;
        sync();
    }

    /** Update status, messages and buttons without touching the box (so typing is never interrupted). */
    function sync() {
        const t = cur();
        const d = dirty();
        const pr = parsed();
        const status = $('status');
        status.textContent = `Template: ${t.name}${t.builtIn ? ' (built-in)' : ''}${d ? ' · unsaved changes' : ''}`;
        status.classList.toggle('dirty', d);
        $('json').classList.toggle('bad', !!pr.err);
        let warn = [];
        if (!pr.err) { try { warn = o.validate(pr.v) || []; } catch (e) { warn = [String(e.message || e)]; } }
        $('msgs').innerHTML = [
            ...(pr.err ? [`<div class="err">✕ ${esc(pr.err)}</div>`] : []),
            ...warn.map(w => `<div class="warn">⚠ ${esc(w)}</div>`),
            ...msgs.map(m => `<div class="${m.kind}">${esc(m.t)}</div>`),
        ].join('');
        if (o.inherited && $('inh')) { let full = ''; try { full = pr.err ? '' : pretty(o.inherited(copy(pr.v))); } catch (e) { full = String(e.message || e); } $('inh').textContent = full; }
        $('rev').innerHTML = btn('rev', 'fa-rotate-left', 'Revert', { title: 'Throw away the changes in the box', off: !d });
        $('save').innerHTML = btn('save', 'fa-floppy-disk', 'Save', { title: `Save into "${t.name}" and use it`, cls: 'rtpl-pri', off: !d || t.builtIn || !!pr.err });
    }

    function act(a) {
        const t = cur();
        msgs = [];
        if (a === 'rev') { edit = null; say('info', 'Changes thrown away.'); }
        else if (a === 'save') {
            const pr = parsed();
            if (t.builtIn || pr.err || !dirty()) return;
            items()[t.id] = { rules: pr.v, updatedAt: Date.now() };
            o.save();
            edit = null;
            say('ok', `Saved into "${t.name}". It is in use now.${applyRules(t.id)}`);
        } else if (a === 'imp') { $('file').click(); return; }
        else if (a === 'exp') {
            const pr = parsed();
            const blob = new Blob([pretty(pr.err ? t.rules : pr.v)], { type: 'application/json' });
            const el = document.createElement('a');
            el.href = URL.createObjectURL(blob);
            el.download = `${o.exportName}-${slugId(t.name)}.json`;
            el.click();
            setTimeout(() => URL.revokeObjectURL(el.href), 1000);
            say('info', `Exported "${t.name}".`);
            sync();
            return;
        }
        render();
    }

    root.addEventListener('click', (e) => {
        const b = e.target.closest('[data-rt]');
        if (b && root.contains(b) && !b.classList.contains('rtpl-off')) act(b.dataset.rt);
    });
    root.addEventListener('keydown', (e) => {
        const b = e.target.closest?.('[data-rt]');
        if (b && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); if (!b.classList.contains('rtpl-off')) act(b.dataset.rt); }
    });
    root.addEventListener('input', (e) => {
        if (e.target.id !== `${p}_rt_json` || cur().builtIn) return;
        edit = e.target.value;
        msgs = [];
        sync();
    });
    root.addEventListener('change', async (e) => {
        const id = e.target.id;
        if (id === `${p}_rt_preset`) {
            const b = o.builtIns[Number(e.target.value)];
            if (!b || cur().builtIn) return;
            edit = pretty(b.rules);
            say('info', `"${b.name}" is in the box: Save to use it in "${cur().name}".`);
            render();
        } else if (id === `${p}_rt_file`) {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (!f || cur().builtIn) return;
            let rules;
            try { rules = JSON.parse(await f.text()); } catch (err) { say('err', `Import failed: ${err.message}`); sync(); return; }
            if (!isObj(rules)) { say('err', 'Import failed: the file must hold one JSON object { … }.'); sync(); return; }
            edit = pretty(rules);
            say('info', `"${f.name}" is in the box: Save to use it in "${cur().name}".`);
            render();
        }
    });

    blocks.push({
        /** The template in use is now id: its rules in use, the box shows them. */
        follow(id) { edit = null; msgs = []; applyRules(id); render(); },
        /** Template fromId was copied to toId: its rules (then the extension's own copy of the rest). */
        copy(fromId, toId) {
            items()[toId] = { rules: copy(rulesOf(fromId)), updatedAt: Date.now() };
            o.save();
            o.onCopy?.(fromId, toId);
        },
        /** Template id was deleted: its rules (then the rest of the extension's for it). */
        remove(id) {
            delete items()[id];
            o.save();
            o.onDelete?.(id);
        },
    });
    applyRules(activeTemplateId());
    render();
    return { refresh: render, pane };
}
