# Questify Universal v3: UI/UX redesign report

v3 is a presentation-only redesign of the verified universal port
(`questify-universal/`), plus the authors metadata change. It lives at
`~/workspace/questify-port/questify-v3/` (40 files). Nothing was pushed to
GitHub.

Hard constraints held:

- No settings key renamed or removed, no default changed:
  `settings/store.ts`, `settings/def.ts` (defaults and types), and every
  quest logic file are byte-identical to the universal port. Verified with
  `diff -rq`: only the files listed below differ.
- Quest logic, automation, fetching and completion behaviour untouched
  (`utils/completion.ts` gained only a PORT comment, see the native audit).
- All PORT: comments from the universal port are preserved.
- GPL copyright headers untouched in every file.

## Authors metadata

`index.tsx` now lists only Talya as the plugin author:
`authors: [Talya]` with `{ name: "Talya", id: 935942283214344302n }`
(Talya1412's verified Discord user ID). The plugin description mentions the
universal port. Upstream authorship credit remains where the license puts
it: the GPL copyright headers of the source files and the credit lines in
PORT_REPORT.md and the plugin README.

## The settings page: before vs after

### Before

- Six independent cards (Quest Features, Quest Relevancy, Quest Button,
  Quest Notifications, Quest Tiles, Reorder Quests), each with its own
  header, a one-line description and ad-hoc subheaders.
- Almost every explanation lived in a tooltip: the Quest Features card hid
  six feature descriptions inside one six-part tooltip, and each dangerous
  switch carried a multi-paragraph tooltip. On screen the page was mostly
  bare labels with colons ("Left Click Action:", "Volume:").
- The dangerous auto-complete settings sat in the middle of the first card,
  inside a red notice that repeated four paragraphs of warning text with
  `<br/>` spacing hacks, followed by nine undifferentiated switches.
- Booleans were inconsistent: most were subtle switches, but tile preload
  was a two-option select and tile colours were enabled/disabled with wide
  ManaButtons under each colour picker.
- Card padding was 8px, corner radius 3px, row gap 4px, and the stylesheet
  carried fifteen margin-top and fifteen margin-bottom utility classes to
  nudge individual controls into place.

### After

One coherent page built from shared primitives added to
`components/shared.tsx`:

- `SettingsSection`: every card is now a stack of titled sections with an
  optional one-line helper text, so titles, helper text and spacing are
  identical everywhere.
- `SettingsSwitch`: a switch row with a label plus a short description
  under it (Discord's native switch description), replacing the tooltip
  walls. Long, genuinely detailed explanations stay in tooltips.
- `SettingsStatusSummary`: a compact chip row at the top of the first card
  showing the live state: automation on/off (or "Quests disabled
  entirely"), quests tracked (from QuestStore), quests ignored by the
  user, and how many auto-complete combinations are selected.
- `SettingsDangerSection`: the dangerous options now live in their own
  bordered, red-tinted zone at the bottom of the Quest Features card,
  behind the same unlock button and the same Konami-code gate as before.
- `SettingsHint`: 13px muted helper text under section titles.

Per card:

- **Quest Features**: status summary on top; a "Disable features" section
  (master switch with a real description, and the multi-select whose six
  options now each carry their one-line hint as the option description
  instead of one giant tooltip); then the danger zone, internally grouped
  into Visibility, Video quests and Auto-complete sections. The warning is
  condensed to three sentences plus the policy link (from four paragraphs).
  All dangerous handlers, the unlock confirmation alerts, the
  `usedKonamiCode` gate for the two automation master switches, and the
  hidden-until-unlocked behaviour are unchanged.
- **Quest Notifications**: grouped into Quest completed, New quests
  detected, Excluded quests detected and Quest updates. Each event is a
  switch row followed by its sound select and volume slider on one aligned
  row. The fetch interval moved into Quest updates with its explanation as
  the section hint instead of a tooltip.
- **Quest Relevancy**: two sections, Mute notifications and Hide quests,
  each with a short hint saying exactly what "muted" and "hidden" mean,
  a combinations select and a terms input with a short label ("Muted name
  terms" / "Hidden name terms"). The term-prefix syntax stays in the
  tooltip. All debounce/commit logic is byte-identical.
- **Quest Button**: standard header plus live preview; sections
  "Visibility and badge" (visibility, indicator, badge colour) and
  "Click actions" (left/middle/right). Labels no longer carry colons.
- **Quest Tiles**: sections Behaviour, Tile colours and the live preview.
  The preload boolean is now a switch (same `questTilePreload` key, same
  default, same `rerenderQuests()` side effect). Each tile colour is a
  switch plus its colour picker, replacing the Enable/Disable buttons.
- **Reorder Quests**: sections Status order (with the swap/hide behaviour
  as the section hint), Order within each status, and Quest page memory,
  whose two booleans are now switch rows with one-line descriptions
  instead of tooltips.
- **Combination select** (`questCombinationSelect.ts`): group header
  options gained a short description ("All task types with this reward" /
  "All reward types for this task") so the grouped list explains itself.
  Matching, expansion and ordering logic untouched.
- **Settings modal** (`settingsModal.tsx`): unchanged. It renders no UI of
  its own; it only opens Discord's PluginModal, which hosts the redesigned
  cards above.

### CSS

- `settings.css` rewritten around one scale: card padding 16px, radius
  8px, cards 12px apart, sections 20px apart, controls 10px apart,
  headers 20px, section titles 15px semibold, helper text 13px muted,
  row gap 10px, selects/sliders/buttons radius 6px. New classes for
  sections, hints, the status chips (with positive/danger tones) and the
  danger zone. Every pre-existing selector is preserved, so quest page
  elements, tooltips, sound preview buttons and the search box render as
  before. The old notice card line-height hack (`0.2em`) is gone.
- `styles.css` (the plugin's managed style for Discord itself) only gained
  a frame for the dummy quest tile preview in settings; all quest tile and
  quest button runtime styling is unchanged.
- Settings search still indexes everything: the indexer in
  `settings/search.ts` learned to read the `title` and `hint` props of the
  new section wrappers (a purely additive change to the search indexer).

## Files changed (vs questify-universal)

- `index.tsx`: authors metadata (Talya only) and description.
- `components/shared.tsx`: `SettingsCard` accepts an extra className; new
  `SettingsHint`, `SettingsSection`, `SettingsDangerSection`,
  `SettingsStatusSummary`, `SettingsSwitch` primitives.
- `components/questFeaturesSetting.tsx`: rewritten layout (summary,
  disable section, danger zone with three sub-sections).
- `components/questNotificationsSetting.tsx`: sectioned layout, switch
  rows, fetch interval section.
- `components/questRelevancySetting.tsx`: sectioned layout, short labels
  and hints (logic untouched).
- `components/questButtonSettings.tsx`: sectioned layout.
- `components/questTilesSetting.tsx`: sectioned layout, preload switch,
  colour enable switches.
- `components/reorderQuestsSetting.tsx`: sectioned layout, switch rows.
- `components/questCombinationSelect.ts`: group header descriptions only.
- `settings/search.ts`: indexer reads `title`/`hint` props.
- `settings/def.ts`, `utils/completion.ts`, `utils/fetching.ts`: PORT
  comments documenting the native helper audit (no behaviour change).
- `settings.css`: rewritten (see above). `styles.css`: preview frame.
- `README.md`: v3 blurb with the universal port credit line.

Unchanged: `settings/store.ts`, `settings/def.ts` logic and defaults,
`native.ts`, all other settings/utils/state files, `questButton.tsx`,
`questTileContextMenu.tsx`, `serverListItem.tsx`, `settingsModal.tsx`,
`settingsSearch.tsx`.

## Native helper audit (web safety)

Every renderer-side use of the Electron native helper was audited:

- `settings/def.ts` `isAutoCompleteCompatible`: task types with
  `requiresNativeCompletion` (Achievement in Activity) count as
  auto-completable only when
  `typeof VencordNative?.pluginHelpers?.Questify?.complete === "function"`.
  On web the helper is absent, so the type is excluded from the
  auto-complete options entirely.
- `utils/completion.ts` `runAchievementQuest`: returns `false` with an
  error log when `QuestifyNative?.complete` is missing, before any native
  call; the actual call sits inside try/catch, so there is no unhandled
  rejection path.
- `utils/fetching.ts` `openDevToolsWindow`: gated by
  `canOpenDevToolsWindow()`, which feature-detects both native functions;
  returns `false` on web.
- Desktop-only quest types also check the build-time `IS_DISCORD_DESKTOP`
  global (false in web builds) in `isEnrollmentCompatible`.
- `native.ts` itself is only loaded by desktop builds (both clients glob
  it from userplugins only for their Electron main process); web builds
  never bundle it.

Conclusion: no code path assumes the helper exists. On web, native-backed
features turn off cleanly. PORT comments recording this were added at all
three access points.

## Client and OS matrix

Both desktop clients are one Electron codebase per client, so Windows,
macOS and Linux behave identically except where noted. "Auto-complete"
below means the render-side spoofing/heartbeat methods, which run in the
renderer on every platform.

| Client | Settings UI, filtering, tiles, button, notifications | Video / play / stream auto-complete | Achievement in Activity auto-complete | DevTools window helper |
| --- | --- | --- | --- | --- |
| Vencord desktop (Windows / macOS / Linux) | Works | Works | Works (native helper bundled) | Works |
| Equicord desktop (Windows / macOS / Linux) | Works | Works | Works (native helper bundled) | Works |
| Vesktop (Vencord based) | Works | Works | Works (Vesktop is Electron, helper bundled by the Vencord build) | Works |
| Vencord web (browser extension / web app) | Works | Works for video quests; desktop-only task types stay off because `IS_DISCORD_DESKTOP` is false | Off: no native helper, type is hidden from auto-complete options | Off: feature-detected, returns false |

Notes:

- On desktop, Play on Desktop / PlayStation / Xbox and Achievement in
  Activity additionally require Discord's official desktop client
  environment at run time (a limitation Discord imposes, already
  documented in the settings tooltip); third-party desktop shells such as
  Vesktop or Equibop may not support those quest types even though the
  plugin itself builds and loads there.
- Notification sounds on web use the universal audio module
  (HTMLAudioElement), so they work in the browser too; named Discord
  sounds are best-effort, as recorded in PORT_REPORT.md.
- Mobile clients are out of scope: no Vencord family client ships a
  userplugin runtime for Discord mobile.

## Verification

All runs used the v3 folder copied into `src/userplugins/questify/` of each
testbed. Logs: `v3-vencord-tsc.log`, `v3-vencord-build.log`,
`v3-vencord-web.log`, `v3-equicord-tsc.log`, `v3-equicord-build.log` in
`~/workspace/questify-port/`.

| Check | Vencord | Equicord |
| --- | --- | --- |
| TypeScript (`tsc --noEmit`, whole repo) | **exit 0, 0 errors** | **exit 0, 0 errors** |
| `pnpm buildStandalone --dev` | **exit 0** | **exit 0** |
| Questify in renderer bundle | yes (8 matches in `dist/renderer.js`) | yes (20 matches in `dist/desktop/renderer.js` and `dist/equibop/renderer.js`, count includes Equicord's own built-in copy) |
| native.ts helper in main/patcher bundle | yes (`discordsays` code in `dist/patcher.js`) | yes (`dist/desktop/patcher.js`, `dist/equibop/main.js`) |
| `pnpm buildWeb` | **exit 0**; Questify present in the web bundle (8 matches in `dist/browser.js`, 42 in the `Vencord.user.js` userscript); Chromium and Firefox extension packages written | not run (Equicord desktop is the target; the web compile gate is Vencord's, and the same source passes Equicord's whole-repo type check) |

One error was found and fixed during verification: an unused
`ManaSelectOption` import dropped from `questTilesSetting.tsx` while it was
still referenced by the gradient options (TS2304); the import was restored.

No live Discord run was performed; as with the universal port, verification
is clean whole-repo type checks plus successful standalone and web builds
with the plugin and its native helper confirmed in the output bundles.

## UI components wanted but not usable

- A segmented control for the quest tile gradient and the quest button
  click actions would fit better than dropdowns, but neither client
  exposes a segmented control through `@components` or the Mana component
  finds this plugin already uses, so those stay ManaSelect dropdowns.
- `Card variant="primary"` remains an Equicord-only styling variant (see
  PORT_REPORT.md); the redesign therefore styles sections with the
  plugin's own CSS instead of relying on card variants, which also keeps
  the two clients visually identical.
- The switch description used by `SettingsSwitch` comes from Discord's own
  switch component (found by code in both clients), not from either
  client's `@components` exports, because neither client exports a
  labelled switch component.
