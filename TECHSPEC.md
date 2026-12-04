# Technical Spec

Pure Node-testable rules/engine modules + Sheet API v2 adapter.

## 1.2.0
- Skill categories: `levelStep`, `levelMax` (normalizeRules). `previewSkillLevel(..., opts)` takes `{ step, max, baseFor, newCost }` (newCost = the category's `newSkillCost`: a new skill's first points learn it at its baseline); a new skill's current level is `baseFor(attr, computed.attrVal)` (the sheet API's `skillBaseFor`, Sheet API v2 + Character Sheet 1.15). `evaluateDraft` refuses a point that would be wasted past `levelMax`. `buildCommitPayload` sends `levelDelta = next - current` (points × step, capped).
- `buildSheetContext` passes `skillBaseFor`. The modal shows points (and the levels they add) and disables + at the cap.
- `CORE_XP_TEMPLATE`: maxLevel 10, attrs at 8 (2), skills 4 a level (step 5, max 99), traits at 3/6/9, abilities at 4/7/10 (separate pools).
- `window.NPCBookProgression.isEnabled()`: whether progression is switched on (its settings). Toggling it fires `npcb-prog:enabled-changed` on document (`detail.enabled`). The character sheet reads it for its view-only mode.
- The level-up pick lists (traits, abilities) list every entry the character can take (no cap; the list scrolls), sorted by name, with "N of M available with your traits, skills and attributes"; the learn-skill bar says the same for new skills.

## Carry-over, full allocation, trait variables
- `carryOver` (normalizeRules, boolean). State `banked: { [pool]: n }` (pool = `poolOf(cat)`: its sharedPool, else its id), read only when `carryOver` is on.
- `activeCategories` also returns a category closed by `availableWhen` that has points banked, as `{ ...cat, bankedOnly: true }` (its own budget is 0). `evaluateCategoryBudgets(cats, vars, banked)` adds the banked points.
- `evaluateDraft` returns `unallocated` (what is left per budgeted pool). Without `carryOver`, any left is an error ("Skills: 5 Skill Point left to allocate."), so Confirm stays disabled. `buildCommitPayload` sets `nextState.banked` from `unallocated` (carryOver) or `{}`.
- `{TRAIT_<name>}`: `state.js` `traitVar(name)`; `buildFormulaVars` sets it to 1 for each of `sheetComputed.traitNames` (the bridge's `getCharacterComputed` adds them from the sheet). `formula.js` reads a missing `TRAIT_*` variable as 0.
- `CORE_XP_TEMPLATE`: skills `25 + 10 * {TRAIT_Quick_Study}` a level (maxPerAdvance 99), `carryOver: false`. `CORE_POINT_BUY_TEMPLATE`: `carryOver: true`.
- `sceneTab.js`: at `maxLevel` (readiness `atMaxLevel`) no "Waiting on Level" list and no level-up button.

## Overview section, positive traits (batch 6)
- `index.js`: with the character sheet's Sheet API v2.4 (`window.NPCBookSheet.registerOverview`), `registerOverviewSection()` adds `{ id: EXT_ID, label: 'Progression', order: 10, render }`, which calls `renderProgressionTab(host, { kind, id, data: {} })` (it reads and writes its own stored state). The NPC Book definition's `sceneTabs` is then empty; without the sheet it keeps the Progression tab. `syncNpcBookRegistration` runs again on `npcbooksheet:ready`.
- Categories' `entryKinds` (normalized to `positive` / `negative`): `advanceModal.js` lists only traits of those kinds (`traitKindOf` from `bridge/sheetApi.js`); `advance.js` refuses a picked trait of another kind (`buildSheetContext().traitKind(name)`).

## Batch 8: the level on the sheet
- `levelOf(state, sheetComputed)` (engine/state.js): the computed sheet's `level` when there is a sheet, else `state.level`. Used by `buildFormulaVars` (`LEVEL`), `evaluateReadiness` (max level), `previewPostAdvancePool` / `activeCategories` (`NEXT_LEVEL`, `PREV_LEVEL`), the modal's badge and the scene tab.
- `buildCommitPayload`: with a sheet (`sheetCtx.computed`), `patch.level = nextLevel` and the state's own `level` is left alone; without one, `nextState.level = nextLevel`. History keeps `fromLevel` / `toLevel`.
- The Overview section passes `inOverview: true`: the scene tab leaves out its level (the sheet's Overview shows it).
- `CORE_XP_TEMPLATE`: skills `if({NEXT_LEVEL} == 5 or {NEXT_LEVEL} == 8 or {NEXT_LEVEL} == 10, 50, if({NEXT_LEVEL} == 9, 40, if({NEXT_LEVEL} >= 6, 30, 20))) + 10 * {TRAIT_Quick_Study}`; category `archmage` (`{PICKED_TRAIT_Archmage} > 0`, budget `6 * {PICKED_TRAIT_Archmage}`, maxPicks 6).
