// Portrait source menu and server image browser.

import { getUserAvatar } from '../../../../../../personas.js';
import { ctx } from '../../core/context.js';
import { esc } from '../../core/utils.js';
import { candidateGalleryFolders, galleryFileLabel, galleryImageUrl, normalizeFolderList, normalizeFolderPath } from '../../logic/gallery.js';
import { normalize } from '../../logic/text.js';
import { closePopovers, placePopover } from '../popover.js';

/** keepOpen: leave other popovers open (e.g. the roster instance popover the menu was opened from). */
export function openPortraitMenu(anchor, actions, { keepOpen = false } = {}) {
    if (keepOpen) $('.npcb-popover.npcb-menu').remove(); else closePopovers();
    const items = [
        ['view', 'fa-expand', 'View full size'],
        ['local', 'fa-upload', 'From this device'],
        ['server', 'fa-images', 'Browse galleries & server images'],
        ['crop', 'fa-crop-simple', 'Crop current'],
        ['generate', 'fa-wand-magic-sparkles', 'Generate'],
        ['remove', 'fa-trash-can', 'Remove'],
    ].filter(([k]) => actions[k]);
    const pop = $(`<div class="npcb-popover npcb-menu">${items.map(([k, icon, label]) => `<div class="npcb-menu-item" data-act="${k}"><i class="fa-solid ${icon}"></i> ${label}</div>`).join('')}</div>`);
    pop.on('click', e => e.stopPropagation());
    pop.on('click', '.npcb-menu-item', (e) => { const k = $(e.currentTarget).data('act'); if (keepOpen) pop.remove(); else closePopovers(); actions[k]?.(); });
    placePopover(pop, anchor);
}

/** Fetch images inside one SillyTavern gallery folder (empty string = root /user/images/). */
async function fetchGalleryImages(folder, headers) {
    try {
        const res = await fetch('/api/images/list', {
            method: 'POST',
            headers,
            body: JSON.stringify({ folder: normalizeFolderPath(folder), sortField: 'date', sortOrder: 'desc' }),
        });
        if (!res.ok) return [];
        const data = await res.json();
        const files = Array.isArray(data) ? data : (Array.isArray(data?.files) ? data.files : []);
        return files
            .map(f => (typeof f === 'string' ? f : (f?.path ?? f?.name ?? '')))
            .filter(Boolean)
            .map(f => ({ label: galleryFileLabel(f), url: galleryImageUrl(folder, f) }))
            .filter(x => x.url);
    } catch {
        return [];
    }
}

/** Discover all gallery folders on the SillyTavern server, with fallback probing if /api/images/folders is unavailable. */
async function discoverGalleryFolders(c, headers) {
    let folders = [];
    let apiOk = false;
    try {
        const res = await fetch('/api/images/folders', { method: 'POST', headers, body: '{}' });
        if (res.ok) {
            folders = normalizeFolderList(await res.json());
            apiOk = true;
        }
    } catch { /* fallback below */ }

    if (!apiOk) {
        const candidates = candidateGalleryFolders(c.characters, c.characterId).slice(0, 60);
        const found = [];
        const batchSize = 8;
        for (let i = 0; i < candidates.length; i += batchSize) {
            const chunk = candidates.slice(i, i + batchSize);
            const results = await Promise.all(chunk.map(async (f) => ({ f, imgs: await fetchGalleryImages(f, headers) })));
            for (const r of results) if (r.imgs.length) found.push(r.f);
        }
        folders = normalizeFolderList(found);
    }
    return folders;
}

/** Browse images stored on the SillyTavern server: gallery folders first, plus character & persona avatars. */
export async function openServerImagePicker() {
    const c = ctx();
    const headers = c.getRequestHeaders();
    const curCharName = c.characterId !== null && c.characterId !== undefined ? String(c.characters?.[c.characterId]?.name || '') : '';

    const box = $(`<div class="npcb-srv">
        <div class="npcb-srv-tabs">
            <div class="menu_button npcb-srv-tab active" data-tab="galleries"><i class="fa-solid fa-images"></i> Galleries</div>
            <div class="menu_button npcb-srv-tab" data-tab="chars"><i class="fa-solid fa-user"></i> Character avatars</div>
            <div class="menu_button npcb-srv-tab" data-tab="personas"><i class="fa-solid fa-id-badge"></i> Persona avatars</div>
            <input type="search" class="text_pole npcb-srv-filter" placeholder="Filter folders…">
        </div>
        <div class="npcb-srv-sub" style="display:none"></div>
        <div class="npcb-srv-grid"><div class="npcb-empty">Loading galleries…</div></div>
    </div>`);

    let chosen = null;
    let tab = 'galleries';
    let currentFolder = null; // null = gallery folder list, '' = root /user/images/, string = folder path
    let folders = [];
    let rootImages = [];
    let items = [];
    const folderCache = new Map();

    const popup = new c.Popup(box, c.POPUP_TYPE.TEXT, '', { wide: true, large: true, allowVerticalScrolling: true, okButton: false, cancelButton: 'Cancel' });

    const drawGrid = () => {
        const q = normalize(box.find('.npcb-srv-filter').val());
        const sub = box.find('.npcb-srv-sub');
        const grid = box.find('.npcb-srv-grid');

        if (tab === 'galleries' && currentFolder === null) {
            sub.hide().empty();
            box.find('.npcb-srv-filter').attr('placeholder', 'Filter gallery folders…');
            const list = [];
            if (rootImages.length) list.push({ key: '', label: 'Root (/user/images)', count: rootImages.length, thumb: rootImages[0]?.url || '', pinned: false });
            for (const f of folders) {
                const pinned = curCharName && normalize(f) === normalize(curCharName);
                const cached = folderCache.get(f);
                list.push({ key: f, label: f, count: cached ? cached.length : null, thumb: cached?.[0]?.url || '', pinned });
            }
            list.sort((a, b) => (b.pinned - a.pinned) || (a.key === '' ? -1 : b.key === '' ? 1 : a.label.localeCompare(b.label, undefined, { sensitivity: 'base' })));
            const filtered = list.filter(x => !q || normalize(x.label).includes(q));
            const openManual = `<div class="npcb-srv-manual"><input type="text" class="text_pole npcb-srv-manual-in" placeholder="Or type a gallery folder name…"><div class="menu_button npcb-srv-manual-go" style="width:auto;margin:0"><i class="fa-solid fa-folder-open"></i> Open</div></div>`;
            if (!filtered.length) {
                grid.html(`<div class="npcb-empty">${list.length ? 'No matching gallery folders.' : 'No gallery folders found.'}</div>${openManual}`);
                return;
            }
            grid.html(filtered.map(x => `<div class="npcb-srv-folder${x.pinned ? ' pinned' : ''}" data-folder="${esc(x.key)}" title="${esc(x.label)}">
                <div class="npcb-srv-fthumb">${x.thumb ? `<img loading="lazy" src="${esc(x.thumb)}">` : '<i class="fa-solid fa-folder-open"></i>'}</div>
                <div class="npcb-srv-flabel"><b>${x.pinned ? '★ ' : ''}${esc(x.label)}</b>${x.count !== null ? `<small class="npcb-dim">${x.count} image${x.count === 1 ? '' : 's'}</small>` : ''}</div>
            </div>`).join('') + openManual);
            return;
        }

        box.find('.npcb-srv-filter').attr('placeholder', 'Filter images…');
        if (tab === 'galleries') {
            const folderLabel = currentFolder === '' ? 'Root (/user/images)' : currentFolder;
            const opts = [
                ...(rootImages.length ? [['', 'Root (/user/images)']] : []),
                ...folders.map(f => [f, f]),
                ...(currentFolder && !folders.includes(currentFolder) ? [[currentFolder, currentFolder]] : []),
            ];
            sub.show().html(`<div class="menu_button npcb-srv-back" style="width:auto;margin:0"><i class="fa-solid fa-arrow-left"></i> All galleries</div>
                <select class="text_pole npcb-srv-jump">${opts.map(([k, lbl]) => `<option value="${esc(k)}" ${k === currentFolder ? 'selected' : ''}>${esc(lbl)}</option>`).join('')}</select>
                <small class="npcb-dim">${items.length} image${items.length === 1 ? '' : 's'} in ${esc(folderLabel)}</small>`);
        } else {
            sub.hide().empty();
        }

        const list = items.filter(x => !q || normalize(x.label).includes(q)).slice(0, 600);
        grid.html(list.length
            ? list.map(x => `<div class="npcb-srv-item" data-url="${esc(x.url)}" title="${esc(x.label)}"><img loading="lazy" src="${esc(x.thumb || x.url)}"><span>${esc(x.label)}</span></div>`).join('')
            : '<div class="npcb-empty">No images here.</div>');
    };

    const openFolder = async (folder) => {
        tab = 'galleries';
        currentFolder = normalizeFolderPath(folder);
        box.find('.npcb-srv-tab').removeClass('active').filter('[data-tab="galleries"]').addClass('active');
        box.find('.npcb-srv-filter').val('');
        box.find('.npcb-srv-grid').html('<div class="npcb-empty">Loading images…</div>');
        if (currentFolder === '' && rootImages.length) {
            items = rootImages;
        } else if (folderCache.has(currentFolder)) {
            items = folderCache.get(currentFolder);
        } else {
            items = await fetchGalleryImages(currentFolder, headers);
            folderCache.set(currentFolder, items);
        }
        drawGrid();
    };

    const loadTab = async (nextTab) => {
        tab = nextTab;
        box.find('.npcb-srv-tab').removeClass('active').filter(`[data-tab="${nextTab}"]`).addClass('active');
        box.find('.npcb-srv-filter').val('');
        if (tab === 'galleries') {
            currentFolder = null;
            drawGrid();
        } else if (tab === 'chars') {
            items = (c.characters || []).filter(ch => ch?.avatar).map(ch => ({ label: ch.name, url: `/characters/${encodeURIComponent(ch.avatar)}`, thumb: c.getThumbnailUrl('avatar', ch.avatar) }));
            drawGrid();
        } else if (tab === 'personas') {
            const ps = c.powerUserSettings?.personas || {};
            items = Object.entries(ps).map(([file, name]) => ({ label: String(name || file), url: getUserAvatar(file), thumb: c.getThumbnailUrl('persona', file) }));
            drawGrid();
        }
    };

    box.on('click', '.npcb-srv-tab', (e) => loadTab(String($(e.currentTarget).data('tab'))));
    box.on('click', '.npcb-srv-folder', (e) => openFolder(String($(e.currentTarget).data('folder'))));
    box.on('click', '.npcb-srv-back', () => { currentFolder = null; box.find('.npcb-srv-filter').val(''); drawGrid(); });
    box.on('change', '.npcb-srv-jump', (e) => openFolder(String(e.target.value)));
    box.on('click', '.npcb-srv-manual-go', () => {
        const f = normalizeFolderPath(box.find('.npcb-srv-manual-in').val());
        if (f) openFolder(f);
    });
    box.on('keydown', '.npcb-srv-manual-in', (e) => {
        if (e.key === 'Enter') { e.preventDefault(); box.find('.npcb-srv-manual-go').trigger('click'); }
    });
    box.on('input', '.npcb-srv-filter', drawGrid);
    box.on('click', '.npcb-srv-item', (e) => { chosen = $(e.currentTarget).data('url'); popup.complete(c.POPUP_RESULT.AFFIRMATIVE); });

    // Load gallery folders & root images immediately, then render the Galleries browser.
    (async () => {
        const [fList, rImgs] = await Promise.all([
            discoverGalleryFolders(c, headers),
            fetchGalleryImages('', headers),
        ]);
        folders = fList;
        rootImages = rImgs;
        // Pre-warm preview thumb for the current chat's character gallery if present
        const matchCur = curCharName ? folders.find(f => normalize(f) === normalize(curCharName)) : null;
        if (matchCur) {
            const curImgs = await fetchGalleryImages(matchCur, headers);
            folderCache.set(matchCur, curImgs);
        }
        drawGrid();
    })();

    await popup.show();
    return chosen;
}
