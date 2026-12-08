// The persona's identity as a template of the chat's user (PERSONA_SYNC): copied, drifts, synced on request.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
    PERSONA_SYNC, NPC_SYNC, SYNC_GROUPS, identityOf, userIdentityFromPersona, templateChanges, syncFromTemplate,
    syncKeys, templateFingerprints,
} from '../../src/logic/instances.js';

const persona = () => ({ outfit: [], gender: 'female', sexuality: 'heterosexual', sexualExperience: 'virgin', ext: { sheet: { hp: 3 } } });

test('identityOf: trimmed strings, empty when missing', () => {
    assert.deepEqual(identityOf({ gender: ' male ', sexuality: 'gay' }), { gender: 'male', sexuality: 'gay', sexualExperience: '' });
    assert.deepEqual(identityOf(null), { gender: '', sexuality: '', sexualExperience: '' });
});

test('userIdentityFromPersona: a chat user starts with a copy of the persona and no pending changes', () => {
    const p = persona();
    const u = { posture: 'Standing', outfit: [], ...userIdentityFromPersona(p) };
    assert.deepEqual(identityOf(u), { gender: 'female', sexuality: 'heterosexual', sexualExperience: 'virgin' });
    assert.deepEqual(templateChanges(u, p, PERSONA_SYNC), []);
});

test('PERSONA_SYNC: only the identity group; persona ext data is never a sync group', () => {
    assert.deepEqual(syncKeys(persona(), PERSONA_SYNC), ['identity']);
    assert.deepEqual(Object.keys(templateFingerprints(persona(), PERSONA_SYNC)), ['identity']);
    const p = persona();
    const u = userIdentityFromPersona(p);
    p.ext.sheet.hp = 9;
    p.outfit = [{ name: 'Cloak', slots: ['other'] }];
    assert.deepEqual(templateChanges(u, p, PERSONA_SYNC), []);
});

test('the chat user drifts on its own: editing the chat copy does not touch the persona or show a change', () => {
    const p = persona();
    const u = { ...userIdentityFromPersona(p) };
    u.sexuality = 'lesbian';
    assert.equal(p.sexuality, 'heterosexual');
    assert.deepEqual(templateChanges(u, p, PERSONA_SYNC), []);
});

test('a persona change shows as pending, sync pulls it in and keeps live state', () => {
    const p = persona();
    const u = { posture: 'Sitting', outfit: ['x'], ext: { sheet: { hp: 1 } }, ...userIdentityFromPersona(p) };
    p.gender = 'male';
    assert.deepEqual(templateChanges(u, p, PERSONA_SYNC), ['identity']);
    syncFromTemplate(u, p, ['identity'], ['identity'], PERSONA_SYNC);
    assert.deepEqual(identityOf(u), { gender: 'male', sexuality: 'heterosexual', sexualExperience: 'virgin' });
    assert.equal(u.posture, 'Sitting');
    assert.deepEqual(u.outfit, ['x']);
    assert.deepEqual(u.ext, { sheet: { hp: 1 } }, 'ext is not part of a persona sync');
    assert.deepEqual(templateChanges(u, p, PERSONA_SYNC), []);
});

test('a persona change left unticked is marked seen and keeps the chat copy', () => {
    const p = persona();
    const u = { ...userIdentityFromPersona(p), sexuality: 'bisexual' };
    p.sexualExperience = 'experienced';
    const changes = templateChanges(u, p, PERSONA_SYNC);
    syncFromTemplate(u, p, [], changes, PERSONA_SYNC);
    assert.equal(u.sexuality, 'bisexual');
    assert.equal(u.sexualExperience, 'virgin');
    assert.deepEqual(templateChanges(u, p, PERSONA_SYNC), []);
});

test('a field cleared on the persona is cleared on sync', () => {
    const p = persona();
    const u = { ...userIdentityFromPersona(p) };
    delete p.sexualExperience;
    syncFromTemplate(u, p, ['identity'], ['identity'], PERSONA_SYNC);
    assert.equal(u.sexualExperience, undefined);
    assert.equal(identityOf(u).sexualExperience, '');
});

test('NPC sync is unchanged by default (NPC_SYNC): fixed groups + ext groups', () => {
    const t = { name: 'A', ext: { wardrobe: {} } };
    assert.deepEqual(syncKeys(t), syncKeys(t, NPC_SYNC));
    assert.deepEqual(syncKeys(t), [...SYNC_GROUPS.map(g => g.key), 'ext:wardrobe']);
});
