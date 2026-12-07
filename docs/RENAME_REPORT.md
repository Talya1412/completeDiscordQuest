# KornolQuest Rename Report: Questify → KornolQuest

Date: 2026-12-08
Source: `~/workspace/questify-port/questify-v3/`
Result: `~/workspace/questify-port/kornolquest-v1.0.0/` (40 files)
Nothing was pushed to GitHub.

## Release versioning

KornolQuest is a new product name, so its release line starts at 1.0.0.
The GitHub release will be titled **"KornolQuest v1.0.0"** with tag
**kornolquest-v1.0.0** (the plain v1.0.0 tag is already taken by the legacy
CompleteDiscordQuest release). Nothing in the plugin folder is labeled v4 or
4.0.0. The plugin folder itself carries no version field or manifest
(Vencord family plugins do not have one); its README.md now states
"Version 1.0.0, the first release under the KornolQuest name", and the one
"v3" wording in a PORT comment and in the README was removed.

Deliberately untouched: `migrationVersion` in settings/store.ts is an
internal settings schema counter (migrations 0 → 1 → 2), not a product
version. Changing it would corrupt the settings migration logic, so it
stays as is.

## What was renamed

Mechanical, verified by a full diff against questify-v3: every changed line
is part of the rename, nothing else changed.

- Plugin identity: `definePlugin` name `"Questify"` → `"KornolQuest"`.
  Installed folder name: `questify` → `kornolquest`.
- Native helper: every `VencordNative.pluginHelpers.Questify` access →
  `.KornolQuest` (settings/def.ts, utils/completion.ts, utils/fetching.ts;
  the local alias `QuestifyNative` → `KornolQuestNative`). native.ts itself
  contains no name and needed no change: both clients register the helper
  under the plugin name automatically.
- Settings access: `QUESTIFY_PLUGIN_NAME` → `KORNOLQUEST_PLUGIN_NAME`
  (value `"KornolQuest"`), `getQuestifySettings` → `getKornolQuestSettings`,
  `useQuestifySettings` → `useKornolQuestSettings`, `QuestifySettings` /
  `QuestifySettingsOverrides` types renamed, and the hardcoded change
  listener paths in settings/automation.ts now use
  `plugins.KornolQuest.${key}`.
- User visible strings: settings search placeholder and aria label,
  settings descriptions, relevancy and reorder descriptions, the two
  dangerous settings warning texts, startup notice titles and buttons
  ("KornolQuest Notice - ...", "Keep Using Dangerous KornolQuest
  Settings", ...), the restart notice text, the injected sort dropdown
  label (`return "KornolQuest"`), and the logger name in utils/logging.ts
  ("Questify" → "KornolQuest"). Casing is exactly "KornolQuest"
  everywhere.
- Internal identifiers: all `questify*` / `Questify*` identifiers,
  including identifiers injected into Discord's code by patch replacement
  strings (questifyProgress, questifyVisibility, questifySorted,
  questifyButton, questifyClaimDeadline, questifyEnrollmentIsCurrent,
  questifyListChanged, questifyInvalid1/2, `$self.questifyFilterGroup`),
  the injected sort enum (`.QUESTIFY="questify"` → `.KORNOLQUEST="kornolquest"`),
  the CSS class prefix (`classNameFactory("questify-")` →
  `"kornolquest-"` in utils/ui.ts, with styles.css and settings.css
  updated to match), CSS custom properties (`--questify-*` →
  `--kornolquest-*` in utils/questTiles.ts and styles.css), and the
  notice body DOM id (`questify-startup-notice-body` →
  `kornolquest-startup-notice-body`).
- README.md inside the plugin folder: product name is now KornolQuest,
  with the version line above. The credit line still names Etorix and
  contributors as the original authors, as the GPL requires.
- Kept unchanged: all GPL copyright headers, `authors: [Talya]`, every
  settings key name and default inside the settings object, all quest
  logic and behaviour, and Discord's own Quest concepts (QuestStore,
  Quest types).

## Persisted keys that reset

Renaming a Vencord family plugin renames its settings namespace, and this
port keys everything off the plugin name, so the reset is total for this
plugin's stored data:

1. **The whole settings namespace `Settings.plugins.Questify` →
   `Settings.plugins.KornolQuest`.** On first run under the new name the
   namespace is empty, so every stored value resets to its default,
   including:
   - `enabled` (the plugin starts disabled until re-enabled),
   - every `definePluginSettings` key in settings/store.ts,
   - `ignoredQuestIDs` (per account ignored quest lists),
   - `resumeQuestIDs` (per account auto complete resume state),
   - `acknowledgedNotices` (both startup notices, IDs
     `quest-ban-warning-2026-08-07` and `quest-ban-warning-2026-08-26`
     unchanged, will be shown once again),
   - `usedKonamiCode`, `autoEnrollQuestsUnpaused`,
     `autoCompleteQuestsUnpaused`, `enrollmentRateLimitBlockedUntil`,
   - `lastQuestPageSort` and `lastQuestPageFilters` (remembered Quests
     page sort and filters),
   - `migrationVersion` (the migration block in settings/store.ts now
     reads and writes `PlainSettings.plugins.KornolQuest` only; the old
     `plugins.Questify` data is not migrated or deleted, it is simply no
     longer read).
2. **The persisted sort value** `lastQuestPageSort`: its default was the
   string `"questify"`, matching the injected Discord sort enum value;
   it is now `"kornolquest"`. It lives inside the namespace above, so it
   resets together with it; there is no separate storage for it.
3. **Native helper path** `VencordNative.pluginHelpers.Questify` →
   `.KornolQuest`: runtime only, nothing persisted, but any external
   caller of the old path would stop working.

Not persisted, no user impact: the CSS class prefix, CSS custom
properties, the notice DOM id, the logger name, and all patch injected
local identifiers are recreated at runtime under the new names.

Practical note: on Equicord, the old userplugins/questify copy should be
deleted when installing kornolquest, otherwise both plugins run.
Equicord's own built in Questify is a separate plugin and now coexists
by name without a collision, though running two quest automation plugins
at once is still not advised.

## Verification (2026-12-08)

Plugin installed as `src/userplugins/kornolquest/` in both testbeds (the
old userplugins/questify test copies were removed first).

- Vencord: `tsc --noEmit` exit 0, 0 errors. `pnpm buildStandalone --dev`
  exit 0; `dist/renderer.js` contains "KornolQuest" (8 matches) and zero
  "Questify"; `dist/patcher.js` contains "KornolQuest" (the native helper
  registry entry under the new name), also present in
  `dist/vencordDesktopMain.js`. `pnpm buildWeb` exit 0;
  `dist/browser.js` contains "KornolQuest" (8 matches), zero "Questify".
- Equicord: `tsc --noEmit` exit 0, 0 errors. `pnpm buildStandalone --dev`
  exit 0; `dist/desktop/renderer.js` and `dist/equibop/renderer.js`
  contain "KornolQuest" (9 matches each), `dist/desktop/patcher.js` and
  `dist/equibop/main.js` contain it once each (native helper under the
  new name). The "Questify" strings in Equicord's bundles come from
  Equicord's own built in upstream Questify plugin inside that repo, not
  from this plugin.
- Final folder grep: zero occurrences of "questify" in any casing in
  `kornolquest-v1.0.0/`.

## Remaining "Questify" occurrences

None in the plugin folder. The only remaining mentions are outside it:
the historical reports (PORT_REPORT.md, V3_REPORT.md, this report) and
the questify-v3 source folder kept for reference. Inside the plugin, the
upstream authorship credit in README.md names Etorix and contributors
without using the old product name as this plugin's name.
