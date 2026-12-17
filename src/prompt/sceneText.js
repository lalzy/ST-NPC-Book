// Builds the {{npcScene}} XML: user block and one block per NPC in the scene.

import { SLOT_LABEL } from '../constants.js';
import { ctx, hasChat } from '../core/context.js';
import { profileOf } from '../core/npcs.js';
import { pipe } from '../core/extHooks.js';
import { attrsWithFields, sectionXml } from '../core/fields.js';
import { traitsOf } from '../core/lockedTraits.js';
import { extensions, runtime } from '../core/runtime.js';
import { settings } from '../core/settings.js';
import { indent, xa, xt } from '../core/utils.js';
import { MENTION_DEPTH, mentionedOffScene } from '../logic/cast.js';
import { dressKnown, exposureSummary, resolveOutfit } from '../logic/outfit.js';
import { PROFILE_FIELDS } from '../logic/profile.js';
import { normalize } from '../logic/text.js';
import { personaData, personaDescription, promptUser, userIdentity, userInScene } from '../scene/persona.js';
import { promptRoster, promptScene } from '../scene/roster.js';

function wearingText(outfit) {
    const s = settings();
    const def = s.conditions[0];
    const parts = (outfit || []).map(w => {
        const cond = w.condition && w.condition !== def ? ` (${w.condition})` : '';
        return `${(w.slots || []).map(k => SLOT_LABEL[k] || k).join(' + ')}: ${w.name}${cond}`;
    });
    return parts.length ? parts.join('; ') : 'nothing';
}

/** <wearing> for a character: what they have on now (self-contained items). isUser: the player's character. */
function outfitXml(outfit, dressed = false, isUser = false) {
    const s = settings();
    if (!s.trackOutfits) return [];
    const worn = resolveOutfit(outfit);
    // Someone whose clothing was never set (no outfit, never dressed or undressed) gets no <wearing> line; the user always
    // gets one (dressKnown)
    if (!dressKnown(worn, dressed, isUser)) return [];
    const exp = s.describeExposure ? exposureSummary(worn) : '';
    return [`<wearing${exp ? ` exposure="${xa(exp)}"` : ''}>${xt(wearingText(worn))}</wearing>`];
}

/** XML contributed by sister extensions for one subject. */
function extXml(subject) {
    const out = [];
    for (const ext of extensions.values()) {
        if (typeof ext.sceneXml !== 'function') continue;
        try {
            // sceneXmlAlways: also called for characters without data for this extension.
            // The user's data: this chat's copy (written by onTrackerEntry / setExtData), else the persona sheet.
            const data = subject.kind === 'user' ? (promptUser().ext?.[ext.id] ?? personaData().ext?.[ext.id]) : subject.template?.ext?.[ext.id];
            if (!data && !ext.sceneXmlAlways) continue;
            const scene = promptScene();
            const xml = ext.sceneXml({ ...subject, data, scene, sceneIds: [...scene.active] });
            if (xml && String(xml).trim()) out.push(String(xml).trim());
        } catch (e) { console.warn(`[NPC Book] extension ${ext.id} sceneXml failed`, e); }
    }
    return out;
}

function buildUserBlock() {
    const s = settings();
    const c = ctx();
    const inner = [];
    const present = !s.trackUser || userInScene(promptUser());
    if (!present) inner.push(`<absent>${xt(c.name1)} is not in this scene. Do not write ${xt(c.name1)} as present: no speech, actions or reactions from them, and the characters can't see or hear them.</absent>`);
    // this chat's user's gender, only when filled (sexuality and sexual experience are never sent)
    const gender = userIdentity(promptUser()).gender;
    if (gender) inner.push(`<identity gender="${xa(gender)}"/>`);
    if (s.personaInUser) { const d = personaDescription().trim(); if (d) inner.push(`<description>${xt(d)}</description>`); }
    if (s.trackUser && present) {
        const u = promptUser();
        if (u.posture) inner.push(`<state posture="${xa(u.posture)}"/>`);
        inner.push(...outfitXml(u.outfit, !!u.dressed, true));
    }
    inner.push(...extXml({ kind: 'user', name: c.name1, subject: personaData(), user: promptUser() }));
    if (!inner.length) return '';
    return [`<user name="${xa(c.name1)}"${present ? '' : ' in_scene="false"'}>`, ...inner.map(x => indent(x, 2)), '</user>'].join('\n');
}

/**
 * Dialogue examples to send for an NPC right now. "mood" examples only while the NPC is in that state;
 * "situation" examples always, labeled with the situation; "always" examples always.
 */
function dialogueExamplesFor(t, inst) {
    const out = [];
    for (const d of t?.dialogue || []) {
        const text = String(d?.text ?? '').trim();
        if (!text) continue;
        if (d.kind === 'mood') {
            if (!d.value || normalize(d.value) !== normalize(inst?.state)) continue;
            out.push({ when: `mood: ${d.value}`, text });
        } else if (d.kind === 'situation' && String(d.value ?? '').trim()) {
            out.push({ when: String(d.value).trim(), text });
        } else {
            out.push({ when: '', text });
        }
    }
    return out;
}

/** One NPC's <char> block, built from the chat's instance only (it carries its own card fields, wardrobe and ext data). */
export function buildCharBlock(inst) {
    const s = settings();
    const t = inst;
    const name = t?.name ?? inst.name ?? inst.id;
    const inner = [];
    const prof = profileOf(t);
    // Sister extensions' fields (API 12) sit among the Identity / Profile attributes at their before/after anchors.
    const traits = traitsOf(t, 'instance'); // with the ones a sister extension locks (API 20)
    const idAttrs = attrsWithFields(s.traitKeys.map(k => ({ key: k, text: traits[k] ? ` ${k}="${xa(traits[k])}"` : '' })), t, 'identity')
        + attrsWithFields(PROFILE_FIELDS.map(f => ({ key: f.key, text: prof[f.key] ? ` ${f.attr}="${xa(prof[f.key])}"` : '' })), t, 'profile');
    if (idAttrs) inner.push(`<identity${idAttrs}/>`);
    inner.push(...sectionXml(t)); // sister extensions' sections (API 13), e.g. <biography goals="…"/>
    const details = (t?.details ?? '').trim();
    if (details) inner.push(`<details>${xt(details)}</details>`);
    const examples = dialogueExamplesFor(t, inst);
    if (examples.length) inner.push(['<dialogue_examples>', ...examples.map(e => indent(`<example${e.when ? ` when="${xa(e.when)}"` : ''}>${xt(e.text)}</example>`, 2)), '</dialogue_examples>'].join('\n'));
    const stAttrs = [
        inst.posture && `posture="${xa(inst.posture)}"`,
        inst.state && `mood="${xa(inst.state)}"`,
    ].filter(Boolean).join(' ');
    if (stAttrs) inner.push(`<state ${stAttrs}/>`);
    if (inst.feelings) inner.push(`<feelings>${xt(inst.feelings)}</feelings>`);
    inner.push(...outfitXml(inst.outfit, !!inst.dressed));
    inner.push(...extXml({ kind: 'char', name, id: inst.id, template: t, instance: inst }));
    // Root fields (API 12) are attributes of <char>, before / after name and id.
    const rootAttrs = attrsWithFields([{ key: 'name', text: ` name="${xa(name)}"` }, { key: 'id', text: ` id="${xa(inst.id)}"` }], t, 'root');
    return [`<char${rootAttrs}>`, ...inner.map(x => indent(x, 2)), '</char>'].join('\n');
}

/** The latest MENTION_DEPTH messages the prompt is built on (a reply being regenerated or swiped is not one of them). */
function recentTexts() {
    const chat = ctx().chat || [];
    const end = Number.isInteger(runtime.genCtx?.targetIdx) ? runtime.genCtx.targetIdx : chat.length;
    return chat.slice(0, end).filter(m => m && !m.is_system).slice(-MENTION_DEPTH).map(m => String(m.mes ?? ''));
}

/** Characters out of the scene whose name or role is in the latest messages: their full blocks, marked as not here. */
function buildMentionedBlock() {
    const list = mentionedOffScene(promptScene(), recentTexts(), (i) => traitsOf(i, 'instance')?.role);
    if (!list.length) return '';
    const note = '<note>Not in this scene; they were mentioned. Do not write them as present unless they arrive.</note>';
    return ['<mentioned_characters>', indent(note, 2), ...list.map(buildCharBlock), '</mentioned_characters>'].join('\n');
}

export function buildSceneText() {
    const s = settings();
    if (!s.enabled || !hasChat()) return '';
    const roster = promptRoster();
    const userBlock = buildUserBlock();
    const mentioned = buildMentionedBlock();
    if (!roster.length && !userBlock && !mentioned) return '';
    const parts = [];
    if (s.sceneHeader) parts.push(s.sceneHeader);
    if (userBlock) parts.push(userBlock);
    if (roster.length) parts.push(['<characters>', ...roster.map(buildCharBlock), '</characters>'].join('\n'));
    if (mentioned) parts.push(mentioned);
    // Sister extensions may rewrite the finished scene text (transformScene); without any it is returned as built.
    return String(pipe('transformScene', parts.join('\n'), { roster }) ?? '');
}
