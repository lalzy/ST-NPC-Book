// The speaker block tag: <character_card id="ID">...</character_card>. Pure; the one place its name is written.
// Every prompt, parser and writer of speaker blocks builds on these.

export const SPEAKER_TAG = 'character_card';

/** `<character_card id="ID">` */
export const speakerOpen = (id) => `<${SPEAKER_TAG} id="${id}">`;

/** `</character_card>` */
export const SPEAKER_CLOSE = `</${SPEAKER_TAG}>`;
