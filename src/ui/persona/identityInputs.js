// Inputs for who the persona / the chat's user is: gender, sexuality and sexual experience (the persona's identity).

import { esc } from '../../core/utils.js';

/** The three identity inputs, filled with `who` ({ gender, sexuality, sexualExperience }). */
export function identityInputsHtml(who) {
    return `<div class="npcb-u-identity">
        <label>Gender <small class="npcb-dim">(sent to the LLM when filled)</small><input class="text_pole npcb-u-gender" value="${esc(who.gender)}" placeholder="e.g. female, male"></label>
        <label>Sexuality <small class="npcb-dim">(not sent)</small><input class="text_pole npcb-u-sexuality" value="${esc(who.sexuality)}" placeholder="e.g. heterosexual, bisexual, gay, asexual"></label>
        <label>Sexual experience <small class="npcb-dim">(not sent)</small><input class="text_pole npcb-u-sexexp" value="${esc(who.sexualExperience)}" placeholder="e.g. virgin, experienced"></label>
        </div>`;
}

/** { gender, sexuality, sexualExperience } as typed in the identity inputs under `root`. */
export function readIdentityInputs(root) {
    const v = (sel) => String(root.find(sel).val() ?? '').trim();
    return { gender: v('.npcb-u-gender'), sexuality: v('.npcb-u-sexuality'), sexualExperience: v('.npcb-u-sexexp') };
}
