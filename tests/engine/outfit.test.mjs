// Outfit operations (src/logic/outfit.js): wearing, slots, catalogs, conditions, exposure.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
    normOutfitChange, findItem, findItemLoose, nameFromRef, makeItem, resolveOutfit, wearItem,
    applyClothing, applyOutfitChange, startingOutfit, outfitBySlot, exposureSummary, dressKnown,
} from '../../src/logic/outfit.js';

const C = ['Worn', 'Wet', 'Torn'];
const names = (o) => o.map(w => w.name).sort();
const jeans = { id: 'blue_jeans', name: 'Blue Jeans', slots: ['lower_outer'] };
const tee = { id: 'tee', name: 'White T-shirt', slots: ['upper_outer'] };
const boots = { id: 'boots', name: 'Boots', slots: ['feet_outer'] };

test('normOutfitChange: object as is, list / string → wear, bare wear, nothing → null', () => {
    assert.deepEqual(normOutfitChange({ outfit: { remove: ['x'] } }), { remove: ['x'] });
    assert.deepEqual(normOutfitChange({ outfit: ['a', 'b'] }), { wear: ['a', 'b'] });
    assert.deepEqual(normOutfitChange({ outfit: 'a' }), { wear: ['a'] });
    assert.deepEqual(normOutfitChange({ wear: ['a'] }), { wear: ['a'] });
    assert.equal(normOutfitChange({}), null);
    assert.equal(normOutfitChange(null), null);
});

test('findItem: by id (case-insensitive) or normalized name; findItemLoose also by all words, preferring the slot', () => {
    const list = [jeans, tee, { id: 'jean_jacket', name: 'Jean Jacket', slots: ['cover'] }];
    assert.equal(findItem(list, 'BLUE_JEANS'), jeans);
    assert.equal(findItem(list, 'blue jeans'), jeans);
    assert.equal(findItem(list, 'jeans'), null);
    assert.equal(findItem(list, ''), null);
    assert.equal(findItemLoose(list, 'jeans'), jeans, 'jeans ~ Blue Jeans (singular word match)');
    assert.equal(findItemLoose(list, 'jean', 'cover').id, 'jean_jacket', 'the slot is preferred');
    assert.equal(findItemLoose(list, 't-shirt'), tee, 'substring');
    assert.equal(findItemLoose(list, 'hat'), null);
});

test('nameFromRef / makeItem: ids read as names; unique ids; slots given or inferred; note kept', () => {
    assert.equal(nameFromRef('blue_silk_dress'), 'Blue silk dress');
    assert.equal(nameFromRef('Blue Jeans'), 'Blue Jeans');
    assert.equal(nameFromRef('hat'), 'hat');
    const taken = new Set(['red_hat']);
    const a = makeItem('Red hat', null, id => taken.has(id), 'a gift');
    assert.deepEqual(a, { id: 'red_hat_2', name: 'Red hat', slots: ['head'], note: 'a gift' });
    assert.deepEqual(makeItem('Thing', ['boots']).slots, ['feet_outer']);
    assert.deepEqual(makeItem('Thing', []).slots, ['other'], 'empty slots → inferred');
});

test('resolveOutfit / startingOutfit: nameless entries dropped, slots normalized', () => {
    const o = resolveOutfit([{ id: 'a', name: 'Hat', slots: ['hat'] }, { id: 'b' }, null]);
    assert.deepEqual(o, [{ id: 'a', name: 'Hat', slots: ['head'] }]);
    assert.deepEqual(startingOutfit({ outfit: [{ name: 'Boots', slots: 'boots' }] }), [{ name: 'Boots', slots: ['feet_outer'] }]);
    assert.deepEqual(startingOutfit(null), []);
    assert.deepEqual(resolveOutfit('nope'), []);
});

test('wearItem: same-slot items come off, stacking slots keep, the same item is not doubled', () => {
    let o = wearItem([], jeans, 'Worn').outfit;
    o = wearItem(o, tee, 'Worn').outfit;
    o = wearItem(o, { id: 'shorts', name: 'Shorts', slots: ['lower_outer'] }, 'Wet').outfit;
    assert.deepEqual(names(o), ['Shorts', 'White T-shirt']);
    assert.equal(o.find(w => w.id === 'shorts').condition, 'Wet');
    o = wearItem(o, { id: 'r1', name: 'Ring', slots: ['other'] }, 'Worn').outfit;
    o = wearItem(o, { id: 'r2', name: 'Bracelet', slots: ['other'] }, 'Worn').outfit;
    assert.equal(o.filter(w => w.slots.includes('other')).length, 2, 'other stacks');
    o = wearItem(o, { id: 'r1', name: 'Ring', slots: ['other'] }, 'Torn').outfit;
    assert.equal(o.filter(w => w.id === 'r1').length, 1, 'wearing it again replaces it');
    assert.deepEqual(wearItem(o, { id: 'x' }, 'Worn'), { outfit: o, ok: false });
});

test('applyClothing: a string / list puts on new free items with inferred slots', () => {
    const r = applyClothing([], ['jeans', 't-shirt', 'boots'], { conditions: C });
    // a hyphenated word with no space reads as an id: "t-shirt" → "T shirt" (nameFromRef)
    assert.deepEqual(r.outfit.map(w => [w.name, w.slots[0], w.condition]), [['jeans', 'lower_outer', 'Worn'], ['T shirt', 'upper_outer', 'Worn'], ['boots', 'feet_outer', 'Worn']]);
    assert.equal(r.created.length, 3);
    assert.deepEqual(r.rejected, []);
});

test('applyClothing: "nothing" takes all off; per-slot keys replace or empty a slot', () => {
    const start = [{ ...jeans, condition: 'Worn' }, { ...tee, condition: 'Worn' }, { ...boots, condition: 'Worn' }];
    assert.deepEqual(applyClothing(start, 'nothing').outfit, []);
    const r = applyClothing(start, { lower_outer: 'skirt', feet: 'none' }, { conditions: C });
    assert.deepEqual(names(r.outfit), ['White T-shirt', 'skirt']);
    const w = applyClothing(start, { tail: 'bow' });
    assert.deepEqual(w.warnings, ['unknown clothing slot "tail"']);
    assert.equal(w.outfit.length, 3);
});

test('applyClothing: wear / remove / condition lists; "remove": "all"; a slot name empties that slot; unknown remove is rejected', () => {
    const start = [{ ...jeans, condition: 'Worn' }, { ...tee, condition: 'Worn' }, { ...boots, condition: 'Worn' }];
    let r = applyClothing(start, { remove: ['jeans'], condition: { tee: 'wet' } }, { conditions: C });
    assert.deepEqual(names(r.outfit), ['Boots', 'White T-shirt']);
    assert.equal(r.outfit.find(w => w.id === 'tee').condition, 'Wet');
    r = applyClothing(start, { remove: 'feet_outer' });
    assert.deepEqual(names(r.outfit), ['Blue Jeans', 'White T-shirt']);
    r = applyClothing(start, { remove: 'all', wear: 'robe' });
    assert.deepEqual(names(r.outfit), ['robe']);
    r = applyClothing(start, { remove: 'cape' });
    assert.deepEqual(r.rejected, ['cape']);
    r = applyClothing(start, { condition: { hat: 'wet' } }, { conditions: C });
    assert.equal(r.warnings.length, 1);
});

test('applyClothing: "name (condition)" sets the condition; an unknown condition stays part of the name', () => {
    let r = applyClothing([], 'jeans (wet)', { conditions: C });
    assert.deepEqual([r.outfit[0].name, r.outfit[0].condition], ['jeans', 'Wet']);
    r = applyClothing([], 'jeans (faded)', { conditions: C });
    assert.deepEqual([r.outfit[0].name, r.outfit[0].condition], ['jeans (faded)', 'Worn']);
    r = applyClothing([], { name: 'Hat', condition: 'torn' }, { conditions: C });
    assert.equal(r.outfit[0].condition, 'Torn');
});

test('applyClothing: catalog items are used (not created); strict rejects anything else; worn items keep their condition', () => {
    const catalog = [jeans, tee];
    let r = applyClothing([], ['Blue Jeans', 'hat'], { catalog, strict: true });
    assert.deepEqual(names(r.outfit), ['Blue Jeans']);
    assert.equal(r.outfit[0].id, 'blue_jeans');
    assert.deepEqual(r.rejected, ['hat']);
    assert.deepEqual(r.created, []);
    r = applyClothing([{ ...boots, condition: 'Wet' }], 'boots', { conditions: C });
    assert.equal(r.outfit[0].condition, 'Wet', 'putting on what is worn keeps its condition');
    r = applyClothing([], 'jeans', { catalog, loose: true });
    assert.equal(r.outfit[0].id, 'blue_jeans', 'loose: word match into the catalog');
    r = applyClothing([], 'jeans', { catalog });
    assert.equal(r.outfit[0].id, 'jeans', 'not loose: a new item');
});

test('applyClothing: placeholder ids copied from the prompt are never clothing; created ids stay unique', () => {
    const r = applyClothing([], ['item_id', 'items', '...', '…'], {});
    assert.deepEqual(r.outfit, []);
    const s = applyClothing([], [{ name: 'Ring', slots: ['other'] }, { name: 'ring', slots: ['other'] }]);
    assert.equal(s.outfit.length, 1, 'same name: replaced, not doubled');
    const t = applyClothing([{ id: 'ring', name: 'Gold ring', slots: ['other'] }], { name: 'Bronze ring', slots: ['other'] }, { catalog: [{ id: 'bronze_ring_x', name: 'x' }] });
    assert.deepEqual(t.outfit.map(w => w.id).sort(), ['bronze_ring', 'ring']);
    const u = applyClothing([{ id: 'ring', name: 'Gold ring', slots: ['other'] }], { name: 'Ring', slots: ['other'] });
    assert.deepEqual(u.outfit.map(w => w.name), ['Gold ring'], '"Ring" is the worn item\'s id: that item, not a new one');
    const v = applyClothing([{ id: 'hat', name: 'Old hat', slots: ['head'] }], [{ name: 'hat!', slots: ['other'] }]);
    assert.ok(v.created.every(c => c.id !== 'hat'), 'a made-up item never takes an id already worn');
});

test('applyOutfitChange: only objects change anything; exact names (no loose matching)', () => {
    const start = [{ ...jeans, condition: 'Worn' }];
    assert.deepEqual(applyOutfitChange(start, 'nothing'), { outfit: start, created: [], rejected: [] });
    const r = applyOutfitChange(start, { remove: ['jeans'] });
    assert.deepEqual(r.rejected, [], '"jeans" is removed by the loose remove');
    const w = applyOutfitChange([], { wear: ['jeans'] }, { catalog: [jeans] });
    assert.equal(w.outfit[0].id, 'jeans', 'wear is exact: "jeans" is not "Blue Jeans"');
    assert.equal(w.created.length, 1);
});

test('outfitBySlot: every slot present; items under each of their slots', () => {
    const dress = { id: 'd', name: 'Dress', slots: ['upper_outer', 'lower_outer'], condition: 'Worn' };
    const m = outfitBySlot([dress, { id: 'x' }]);
    assert.equal(Object.keys(m).length, 16);
    assert.equal(m.upper_outer[0].item, dress);
    assert.equal(m.lower_outer[0].condition, 'Worn');
    assert.deepEqual(m.head, []);
});

test('exposureSummary: naked, accessories only, topless, bottomless, underwear, barefoot', () => {
    const w = (...slots) => slots.map((s, i) => ({ id: `i${i}`, name: `I${i}`, slots: [s] }));
    assert.equal(exposureSummary([]), 'completely naked');
    assert.equal(exposureSummary(w('other')), 'naked except for accessories, barefoot');
    assert.equal(exposureSummary(w('lower_outer', 'feet_outer')), 'topless (bare chest)');
    assert.equal(exposureSummary(w('upper_outer', 'feet_inner')), 'bottomless (genitals exposed)');
    assert.equal(exposureSummary(w('upper_inner', 'lower_inner')), 'in underwear only, barefoot');
    assert.equal(exposureSummary(w('cover', 'lower_inner', 'feet_outer')), 'lower body in underwear only');
    assert.equal(exposureSummary(w('upper_inner', 'lower_outer', 'feet_outer')), 'upper body in underwear only');
    assert.equal(exposureSummary(w('upper_outer', 'lower_outer', 'feet_outer')), '');
});

test('dressKnown: something worn, or clothing set once; the user always (an undressed user is sent as naked)', () => {
    assert.equal(dressKnown([], false), false, 'an NPC never dressed: unknown, no <wearing>');
    assert.equal(dressKnown([], true), true, 'undressed by the story: known');
    assert.equal(dressKnown([{ name: 'Cloak' }], false), true);
    assert.equal(dressKnown([], false, true), true, 'the user, nothing worn, never dressed: still known');
    assert.equal(dressKnown(undefined, false, true), true);
});

test('the outfit rules: <wearing> is all a character has on; a wardrobe or other clothing list is owned, not worn', async () => {
    const { DEFAULT_OUTFIT_RULES } = await import('../../src/constants.js');
    assert.match(DEFAULT_OUTFIT_RULES, /<wearing> is what each character has on right now, and the only thing they have on/);
    assert.match(DEFAULT_OUTFIT_RULES, /<wardrobe>.*OWNS, not what they wear/);
    assert.match(DEFAULT_OUTFIT_RULES, /even if they wore something else earlier/);
});
