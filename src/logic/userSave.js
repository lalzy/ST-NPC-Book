// What the user popover's Save writes (ui/roster/userEditor.js). Pure.

/**
 * The user to store on Save: the user as it is now (`now`: the scene's current user, read at Save, so what was written
 * while the popover was open is kept, such as another extension's data written through setExtData, or the in-scene
 * switch), with the popover's own posture and outfit, and its scene tabs' drafts (`drafts`: { [extension id]: data };
 * only those extensions' data is replaced). A new object; nothing given is changed.
 */
export function userOnSave(now, { posture, outfit, drafts = {} }) {
    const out = { ...structuredClone(now ?? {}), posture, outfit: structuredClone(outfit), dressed: true };
    if (Object.keys(drafts).length) out.ext = { ...(out.ext || {}), ...structuredClone(drafts) };
    return out;
}
