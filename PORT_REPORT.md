# Questify universal port: report

Port of Questify (by Etorix and contributors, from Equicord/Equicord `main`,
GPL-3.0-or-later) that builds and runs as a **userplugin on both Vencord and
Equicord** (and therefore Vesktop, which is built on Vencord). All original
GPL copyright headers and Etorix's authorship credit are preserved.

- Source mirror (verbatim upstream): `~/workspace/questify-take/questify/` (36 files)
- Ported plugin: `~/workspace/questify-port/questify-universal/` (40 files, ~500 KB)
- Testbeds: `~/workspace/questify-port/Vencord/` and `~/workspace/questify-port/Equicord/`
  (shallow clones, plugin tested in `src/userplugins/questify/` in both)
- Nothing was pushed to GitHub.

## Verification results (the acceptance gate)

| Check | Vencord | Equicord |
| --- | --- | --- |
| `pnpm install --ignore-scripts` | OK (pnpm 12.15.0) | OK (pnpm 12.18.0) |
| TypeScript (`tsc --noEmit`, whole repo) | **exit 0, 0 errors** | **exit 0, 0 errors** |
| Full build (`pnpm buildStandalone --dev`) | **exit 0** | **exit 0** |
| Questify present in renderer bundle | yes (10 matches in `dist/renderer.js`) | yes (22 matches, includes Equicord's own built-in copy) |
| native.ts helper in main/patcher bundle | yes (`discordsays` code in `dist/patcher.js` and `dist/vencordDesktopMain.js`) | yes (`dist/desktop/patcher.js`, `dist/equibop/main.js`) |

For contrast, the unmodified mirror dropped into Vencord produced **59
TypeScript errors**, all inside the plugin (missing Quest types, missing
QuestStore export, Equicord-only APIs). Logs: `vencord-tsc.log` (before),
`vencord-tsc2.log` (after, empty), `equicord-tsc.log` (empty),
`vencord-build.log`, `equicord-build.log` in `~/workspace/questify-port/`.

## Dependency mapping

| Equicord-only dependency | Where Questify used it | Universal replacement |
| --- | --- | --- |
| `EquicordDevs.Etorix` from `@utils/constants` | `index.tsx` author field | Author object inlined in `index.tsx` with Etorix's real name and Discord ID from Equicord's constants: `{ name: "Etorix", id: 94597845868355584n }`, typed as `PluginAuthor` |
| `@api/AudioPlayer` (`playAudio`, `createAudioPlayer`, `defaultAudioNames`, `AudioPlayerInterface`) | `index.tsx`, `utils/fetching.ts`, `components/questNotificationsSetting.tsx` | New local module `utils/audio.ts` with the same exports and signatures, implemented on a plain `HTMLAudioElement`. Discord's built-in sound names (e.g. `discodo`, `bop_message1`) are resolved through the webpack require context that bundles Discord's `.mp3` assets (a Discord module, found lazily via `@webpack`, which both clients provide); URLs and data URIs play directly |
| `AudioPlayerAPI` plugin dependency | `index.tsx` `dependencies` | Dropped. Only `ServerListAPI` remains, because it exists in both clients (Vencord `src/plugins/_api/serverList.ts`, Equicord likewise) |
| `ServerListItem` component re-exported from `@api/ServerList` | `components/questButton.tsx` | Vendored copy at `components/serverListItem.tsx` (from Equicord `src/components/ServerListItem.tsx`, GPL header kept). It renders Discord's own guild list item, pill and badge components via `@webpack` code finds that exist in both clients. The `addServerListElement` / `removeServerListElement` / `ServerListRenderPosition` functions themselves exist in both clients' `@api/ServerList` and are unchanged. Its one CSS rule was folded into the plugin's `styles.css` |
| Quest types (`Quest`, `QuestUserStatus`, `QuestTask…`, …) and quest enums (`QuestTaskType`, `QuestRewardType`, `QuestTargetedContent`, `QuestTaskJoinOperator`) from `@vencord/discord-types` / `@vencord/discord-types/enums` | 14 files | New local module `types/quest.ts`, copied from Equicord's discord-types fork (`enums/quests.ts` and `src/stores/QuestStore.d.ts`, GPL-3.0-or-later). Plain Vencord's discord-types package contains no Quest typings at all. The enums are compile-time `const enum`s, exactly as upstream ships them |
| `QuestStore` from `@webpack/common` | 9 files | New `utils/questStore.ts`: `findStoreLazy("QuestStore")` from `@webpack` (identical in both clients), typed with the local `QuestStore` interface. Equicord's common stores add this export; plain Vencord's do not. The store object itself is Discord's, identical at runtime |
| `PluginSettingDef.restartNeeded` (Equicord type extension) | read in `settings/restartTracking.ts` | Read through a cast to `{ restartNeeded?: boolean }`. The flag is still written by `settings/store.ts` on both clients (values persist the same way) |
| `Card variant="primary"` (Equicord Card extension) | `components/shared.tsx` | Same runtime value kept, passed through a typed constant cast, because plain Vencord's Card variant type has no `"primary"` (its styling falls back to the default look for unknown variants, so Vencord renders the default card style) |
| `ColorPicker` `disabled` prop (Equicord props extension) | `components/shared.tsx`, passed by two settings components | `disabled?: boolean` declared on the port's wrapper props type. On Equicord the prop is honoured natively; on Vencord it is ignored by Discord's component (the settings label still dims via the existing `withDimmedClass` logic) |
| `native.ts` Electron helper (`VencordNative.pluginHelpers.Questify.…`) | `native.ts`, `settings/def.ts`, `utils/completion.ts`, `utils/fetching.ts` | **No change needed.** Both clients glob `native.ts` from `src/userplugins/<plugin>/` in their desktop builds (Vencord: `plugins` + `userplugins`; Equicord: `plugins` + `equicordplugins` + `userplugins`), keyed by the plugin name `Questify`, and both expose the same `VencordNative.pluginHelpers` path at runtime. Verified in both builds above |

Everything else Questify imports (`@api/Settings`, `@api/Notifications`,
`@api/PluginManager`, `@api/ServerList` functions, `@webpack`,
`@webpack/common`, `@components/*`, `@utils/*`, `@components/settings/tabs/plugins/PluginModal`,
the Mana-style settings components defined locally in `components/shared.tsx`)
already exists with compatible shapes in both clients and was left untouched.
Quest logic, settings definitions, and UI behaviour were not changed beyond
the adaptations above. Every adaptation carries a `PORT:` comment in the code.

## Files changed

New files:

- `utils/audio.ts`: universal audio module (see mapping table)
- `utils/questStore.ts`: cross-client QuestStore lookup
- `types/quest.ts`: Quest typings and const enums copied from Equicord's discord-types
- `components/serverListItem.tsx`: vendored ServerListItem component

Edited files (import swaps to the local modules above, plus the noted fixes;
quest logic untouched):

- `index.tsx`: audio import, author object inlined, `AudioPlayerAPI` dependency dropped, Quest type and QuestStore imports rerouted
- `utils/fetching.ts`, `components/questNotificationsSetting.tsx`: audio imports rerouted
- `components/questButton.tsx`: ServerListItem import rerouted to the vendored copy
- `components/questCombinationSelect.ts`, `components/questTileContextMenu.tsx`,
  `components/questTilesSetting.tsx`, `settings/automation.ts`, `settings/def.ts`,
  `settings/fetching.ts`, `settings/ignoredQuests.ts`, `utils/completion.ts`,
  `utils/filtering.ts`, `utils/logging.ts`, `utils/questState.ts`,
  `utils/questTiles.ts`: Quest type/enum and QuestStore imports rerouted
- `components/shared.tsx`: Card variant cast, ColorPicker `disabled` prop declared
- `settings/restartTracking.ts`: `restartNeeded` read through a cast
- `styles.css`: the vendored component's single CSS rule appended

Unchanged: `native.ts`, `state.ts`, `settings.css`, `README.md`, and all other
files are byte-identical to the upstream mirror.

## Install instructions

The port is a userplugin: the whole `questify-universal/` folder is dropped in
as a folder named `questify` (folder name is flexible; the plugin name inside
is `Questify`).

Vencord / Vesktop:

1. Clone Vencord from source (userplugins require a source build):
   `git clone https://github.com/Vendicated/Vencord`
2. Copy the port: `questify-universal/` → `Vencord/src/userplugins/questify/`
3. `pnpm install`, then `pnpm build`, then `pnpm inject`
4. In Discord settings, Vencord → Plugins: enable **ServerListAPI** (declared
   dependency, auto-enabled) and **Questify**.

Equicord:

1. Clone Equicord from source: `git clone https://github.com/Equicord/Equicord`
2. Copy the port: `questify-universal/` → `Equicord/src/userplugins/questify/`
   (the `userplugins` folder, not `equicordplugins`)
3. `pnpm install`, then `pnpm build`, then `pnpm inject`
4. Enable **Questify** in settings. Note the limitation below about Equicord's
   built-in copy.

Web builds (`buildWeb`) also bundle the plugin; the `native.ts` helper is
desktop-only, as upstream (Achievement in Activity completion and the
DevTools helpers need Electron).

## Known limitations (things the type check and build cannot prove)

- **Webpack finds are runtime lookups.** The vendored ServerListItem
  (Discord's guildless list item, pill and NumberBadge components), the quest
  patches in `index.tsx`, and the audio module's `.mp3` require context are
  resolved against Discord's own modules at runtime. Both clients search the
  same Discord build, so they should resolve identically, but a Discord update
  can break a find on both clients at once. This is the same fragility
  upstream Questify already has; it was not introduced by the port.
- **Notification sounds on Vencord are best-effort.** Equicord's AudioPlayer
  uses Discord's internal audio constructor; the port's HTMLAudioElement
  player resolves sound names through Discord's asset context. If Discord
  changes how sounds are bundled, named sounds silently stop (the settings
  preview and alerts simply make no sound) while URL/data-URI sounds keep
  working. Sound previews also cannot be re-processed (no speed/pitch
  processing pipeline); volume and playback behave the same.
- **Equicord ships its own Questify.** On Equicord, the built-in copy in
  `src/equicordplugins/questify` and this userplugin share the plugin name
  `Questify` and the same settings storage (`plugins.Questify`). Running both
  at once is not advised; on Equicord the universal build matters mainly as
  proof of portability. Vencord/Vesktop is the real target.
- **Card colour on Vencord.** The settings cards use `variant="primary"`,
  an Equicord Card extension; on Vencord the cards render with the default
  card styling. Purely cosmetic.
- **ColorPicker disabled state on Vencord** is visual only (dimmed label);
  Discord's Vencord-side ColorPicker does not accept a disabled prop, so the
  swatch itself stays clickable when the parent setting is off. On Equicord
  it is disabled natively.
- **No live Discord run was performed.** Verification is: clean whole-repo
  `tsc --noEmit` and successful standalone builds on both clients, with the
  plugin and its native helper confirmed present in the output bundles.
  Actually starting Discord with the plugin enabled was out of scope for this
  VM.
