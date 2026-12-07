# Questify Mobile: research and build report

Date: 2026-12-07. Author of the port: Talya (Discord ID 935942283214344302). Upstream Questify: Etorix and contributors, GPL-3.0-or-later.

Deliverable: [questify-mobile/](sandbox://workspace/questify-mobile/questify-mobile), a plugin in the shared Vendetta format. **Primary target: Revenge. Same build also targets Kettu (and legacy Bunny/Vendetta).** Nothing was pushed to GitHub. Nothing was run on a real phone; see "Verified vs unverified" for the exact line.

---

## 1. The three directed references

### 1.1 Revenge (primary target)

- **What it is:** a client modification for Discord **Android**, "continuation of Bunny" in its own README, from the revenge-mod project: bundle repo `github.com/revenge-mod/revenge-bundle`, loaders RevengeXposed (root) and Revenge Manager (non-root APK patching). License BSD-3-Clause.
- **Maintenance state, checked 2026-12-07:** actively maintained. `revenge-bundle` last pushed 2026-10-28, 1,743 stars, release workflow active; the Discord Client Encyclopedia also lists Revenge as Active on Android (and, notably, Discontinued on iOS: Revenge is Android-only in practice).
- **Plugin format and API:** Revenge carries two plugin systems: its own Bunny-spec addon manager (`src/lib/addons/plugins` in the bundle) and a **Vendetta compatibility layer** (`src/core/vendetta/plugins.ts`). Plugins in the Vendetta spec are a folder served over HTTPS containing `manifest.json` plus a bundled JS file; the manifest carries `name`, `description`, `authors[]` (`{name, id}`), `main`, and after building, a sha256 `hash`; code imports `@vendetta/*` modules, which the client provides as globals (`vendetta.metro`, `vendetta.plugin`, `vendetta.ui.toasts`, ...). Users install by pasting the plugin URL into the client's Plugins page.
- **What was taken:** the target format itself. Because Revenge, Kettu and Bunny all load this one spec, building to it covers the whole living lineage with a single artifact. The build script is adapted from the official template `github.com/vendetta-mod/plugin-template` (rollup + swc + esbuild, IIFE output, `@vendetta` imports mapped to globals, manifest hash computed at build time).

### 1.2 Endcord (protocol cross-check; no quest implementation exists)

Two different projects share the name, and neither implements the quest protocol:

- **sparklost/endcord** (1,052 stars, pushed 2026-12-07): "the most feature rich Discord TUI client", a from-scratch Python terminal client speaking to Discord's API and gateway directly with a user token. **It contains no quest code at all**: a full text search of the cloned repo for quest endpoints, stores or task types finds nothing (the only "quest" hits are the substring inside "request"). There is nothing to mine for listing, enrollment, progress or claiming.
- **Endcord/Endcord** (TypeScript, pushed 2026-12-06): despite the name, this is a Vencord-family client mod project, not a from-scratch client. It does carry a `packages/discord-types` package (forked from the same type definitions the desktop Questify port used) including `enums/quests.ts` and `src/stores/QuestStore.d.ts`, and it bundles a Questify plugin (there is a `previews/Questify.webm` in the repo).
- **What was taken:** independent confirmation of the quest enums and store shape from Endcord's discord-types, most importantly `QuestTargetedContent.QUEST_HOME_MOBILE = 12` (the enrollment location a phone tap reports) and the QuestStore surface (`quests` map, `getQuest`, `isQuestAccessSuspended`, `questEnrollmentBlockedUntil`). Those values are used in `src/quests.ts` and `src/engine.ts`. The premise that a from-scratch client would have the raw protocol written down did not hold; the protocol had to come from Venus instead.

### 1.3 Venus patches (the mobile protocol source)

- **What it is:** `github.com/VenusIsJaded/Venus-Patches` (223 stars, pushed 2026-11-05): an independent **Morphe** patch set for the Discord Android app (Morphe is the ReVanced successor patching framework; patches are Kotlin, applied to the APK, with a large injected JavaScript payload, `patches/src/main/resources/venus/bootstrap.js`, about 1.8 MB, that runs inside Discord's Hermes JS bundle and addresses Discord's internal modules by numeric module id). Its patch list includes **"Complete Quests automatically"**: "Finishes video, Play and Activity Quests in the background." Venus features also interoperate with Revenge (its custom themes and icon packs state "Works with Revenge").
- **What was taken (this is where the mobile protocol actually comes from):**
  - **Enrollment body.** Venus's `questEnrollBody` builds `{ location: 12, ...adDecision, metadata_sealed, traffic_metadata_sealed }`, filling the sealed fields from Discord's internal QuestDataUtils module. A plugin has no stable Metro name for that module, so the port sends the same shape with both sealed fields null (`src/quests.ts` `enrollQuest`).
  - **Video pacing.** Venus mirrors Discord's own VideoQuestPlayer: progress is credited at most at elapsed wall time since enrollment plus about 10 s of leeway, reports go out when the position passes the last report by 6 to 8 s and carry the position itself, and credited progress is always read back from the server reply. The port implements exactly this cap in `src/engine.ts` `runVideoQuest`; this also means the desktop plugin's "complete quicker" idea does not transfer to mobile, because the server cap is elapsed time either way.
  - **Heartbeat body and pacing.** Venus's `questHeartbeat` sends `{ application_id, terminal: false }`, plus `executable_path` for game quests, resolved from `GET /applications/public?application_ids={id}` by picking a real Windows exe from the app's `executables` list (never a launcher/test/helper) and taking its last two path components. Beats go once a minute; when a minute or less remains, the wait is the remainder plus one second; completion is only real when a reply carries `completed_at`; stopping mid-flight sends one final `{ terminal: true }` beat. All of this is implemented in `src/quests.ts` (`sendHeartbeat`, `resolveExecutablePath`) and `src/engine.ts` (`runHeartbeatQuest`, `sendTerminalBeat`). There is **no `stream_key`** in any of this; the older Kettu orb plugin's `{ stream_key: "spoofed_session" }` body does not match how Discord's own client beats.
  - **The identity wall.** Venus sends Play and Activity heartbeats **disguised as the Windows desktop client**: it rewrites `X-Super-Properties` and the User-Agent on those requests and relies on a native Morphe patch hook so the app's native UA interceptor leaves them alone, because, in its own words, "Discord answers 401 when a phone reports play time". A Vendetta-lineage plugin issues requests through the client's own HTTP module and cannot rewrite those headers, and has no native hook. Consequence, stated plainly: **heartbeat completion from a pure plugin is expected to be refused (401) for most accounts**, so it ships experimental and off by default.
  - **Operational discipline.** One quest at a time, soonest expiring first; enroll one at a time and only while the app is in the foreground (a background enrollment carries `client_app_state: "background"`, which no real tap can produce; a plugin cannot reliably detect foreground state, see Risks); refusal backoff of hours vs network-failure backoff of minutes, honouring `retry_after`; giving up after 5 stalled heartbeats; checking the store's `isQuestAccessSuspended` flag ("Discord may pause Quests on accounts that complete them automatically" is Venus's own settings footnote). The engine adopts all of these except foreground detection.
  - **Claiming.** Venus deliberately never claims: its settings end with "You still claim rewards yourself." Desktop Questify does the same. The port implements claiming but defaults it off, following both references.
  - **Stream quests** are skipped by Venus ("Stream Quests need a real stream"), by desktop Questify's design, and by this port.

### 1.4 Which one the plugin targets, and why

**Revenge's format (the shared Vendetta spec), because it is the only one of the three that is a plugin target at all.** Venus is a native APK patch set, not a plugin host; its value is protocol knowledge, and its one capability the port cannot reproduce (client-identity spoofing) is precisely the one that needs native patching. Endcord is either a TUI client with no quests (sparklost) or another Vencord-family mod whose useful contribution is type definitions (Endcord/Endcord). Revenge is actively maintained, Android-first (Talya is on Android), and its Vendetta compatibility layer means the identical build also installs on Kettu, which is the lineage's iOS hope.

### 1.5 Rest of the lineage, for the record

- **Vendetta** (vendetta-mod/Vendetta): archived, last push 2024-02-06. Discontinued; the origin of the format.
- **Bunny** (bunny-mod/Bunny, the pyoncord fork of Vendetta): last push 2025-05-17, listed Discontinued in the Discord Client Encyclopedia. The format's second generation.
- **Kettu** (cocobo1/Kettu on Codeberg, "A Discord mobile app client modification continuing Bunny's mission"): updated 2026-10-23, listed Active on Android and iOS. Same plugin format; install via KettuManager (non-root) or KettuXposed (root) on Android, KettuTweak on iOS.
- **Revenge**: see 1.1. The living centre of the lineage at the end of 2026. (The Kettu team's next project, Rain, is a from-scratch mod still in beta and not a plugin target yet.)

---

## 2. Quest protocol findings

### 2.1 What the desktop Questify actually does (source: ~/workspace/questify-port/questify-universal)

Desktop Questify almost never calls quest REST endpoints. It resolves Discord's internal QuestActions functions by code search (`utils/completion.ts` lines 97-106):

- `reportVideoProgress = findByCodeLazy(".QUESTS_VIDEO_PROGRESS(")`
- `sendHeartbeat = findByCodeLazy(".QUESTS_HEARTBEAT(")` with options `{ questId, streamKey?, applicationId?, terminal?, executableFingerprint? }`
- `enrollInQuestNative = findByCodeLazy('type:"QUESTS_ENROLL_BEGIN",')`, fed by `makeEnrollmentData` (quest content, position, row index)
- `fetchAndDispatchQuests = findByCodeLazy("QUESTS_FETCH_CURRENT_QUESTS_BEGIN")` (`utils/fetching.ts` line 47)

and reads all state from the Flux **QuestStore** (via the port's `utils/questStore.ts`, `findStoreLazy("QuestStore")`; `quest.config.taskConfigV2.tasks`, `quest.userStatus.{enrolledAt, completedAt, claimedAt, progress[TYPE].value}`). The only literal REST calls in the entire desktop tree are `GET /quests/{questId}` (`utils/fetching.ts` line 53) and `GET /oauth2/tokens` (`utils/completion.ts` line 140, for the activity grant flow). ACHIEVEMENT_IN_ACTIVITY on desktop is done by launching the real activity and running a native Electron helper (`native.ts` `complete()`) that speaks to `https://{appId}.discordsays.com` with an activity auth code and proxy ticket; none of that exists on a phone.

### 2.2 The REST equivalents (what this port calls)

Through the client's own authenticated HTTP module (Metro `findByProps("get", "post", "put")`, relative URLs, the module attaches token and fingerprint headers). Corroborated independently by the published Kettu plugin Hetart234/orb-quest-plugin and by Venus's `questRequest` calls:

| Action | Endpoint | Body / notes |
|---|---|---|
| List my quests | `GET /quests/@me` (fallback `GET /quests/user`) | Or read QuestStore directly; the port tries the store first, then REST |
| Get one quest | `GET /quests/{id}` | Also the only quest GET the desktop code makes literally |
| Enroll | `POST /quests/{id}/enroll` | `{ location: 12, metadata_sealed: null, traffic_metadata_sealed: null }` per Venus; reply body is the new user status (snake_case) |
| Video progress | `POST /quests/{id}/video-progress` | `{ timestamp: seconds }`; server cap is elapsed-since-enroll + ~10 s; reply carries updated status, `completed_at` when done |
| Play / Activity heartbeat | `POST /quests/{id}/heartbeat` | `{ application_id, terminal: false }` (+ `executable_path` for games); terminal beat is exactly `{ terminal: true }`; reply `{ progress: { TYPE: { value } }, completed_at }`; phone identity gets 401 (see 1.3) |
| Game lookup | `GET /applications/public?application_ids={id}` | Source of the `executables` list for `executable_path` |
| Claim reward | `POST /quests/{id}/claim-reward` (fallback `POST /quests/{id}/claim` on 404) | Neither reference claims in code; implemented here, off by default |

Task types (desktop `types/quest.ts` lines 149-160, matching Endcord's enums): `WATCH_VIDEO`, `WATCH_VIDEO_ON_MOBILE`, `PLAY_ON_DESKTOP`, `PLAY_ON_DESKTOP_V2`, `PLAY_ACTIVITY`, `PLAY_ON_XBOX`, `PLAY_ON_PLAYSTATION`, `STREAM_ON_DESKTOP`, `ACHIEVEMENT_IN_GAME`, `ACHIEVEMENT_IN_ACTIVITY`. Quest variants flag 36 (`QuestVariants.MOBILE_ACTIVITY_QUEST`, per Venus) marks an activity quest the phone app reports itself.

---

## 3. Feature matrix: desktop vs this mobile port

| Feature | Desktop Questify | Questify Mobile | Why |
|---|---|---|---|
| Quest list with progress | Yes, full quest home UI patches | Yes, list in the plugin settings page | No quest-home patching surface is used; settings page is the portable UI |
| Auto enroll | Yes | Yes | Same endpoint; body per Venus, foreground caveat in Risks |
| Auto complete WATCH_VIDEO / WATCH_VIDEO_ON_MOBILE | Yes | Yes | 1x pacing with the server's elapsed+10 s cap, progress read back from replies |
| Auto complete PLAY_ON_DESKTOP(_V2) | Yes (fakes a running game on the same machine) | Experimental, off by default | Needs desktop identity on the wire; a plugin sends phone identity and Discord answers 401 (Venus needed a native patch for this) |
| Auto complete PLAY_ACTIVITY | Yes (launches the real activity) | Experimental, off by default | Same heartbeat identity wall; the launch-the-activity path is desktop-only |
| ACHIEVEMENT_IN_ACTIVITY | Yes (native Electron helper, discordsays.com) | No | The native helper and activity auth flow have no mobile equivalent |
| PLAY_ON_XBOX / PLAYSTATION | Yes (heartbeat with console title ids) | No | Same heartbeat wall, plus console session semantics a phone cannot reproduce |
| STREAM_ON_DESKTOP | Skipped upstream too | No | Every implementation agrees: needs a real Go Live |
| Claim rewards | Manual only, by design | Implemented, off by default | Follows both references; toggle exists for those who accept it |
| Notifications | Sounds + toasts, quest tile UI | Toast on finish, alert on completion | Client toasts/alerts are the portable surface; no tile patching |
| Settings | Rich in-client quest settings pages | Toggles: auto enroll, auto complete, auto claim, speed mode, experimental heartbeats, quest list | Core controls only, per brief |
| Quest tile theming, sorting, filtering UI, server list button | Yes | No | Pure desktop UI patching; out of scope for a protocol port |

---

## 4. Build and verification

Environment: Node v24.22.1, npm 10.9.4, this VM. Commands run in `questify-mobile/`:

- `npm install --legacy-peer-deps`: OK (57 packages). Plain `npm install` fails on peer resolution in the template's old dependency set, hence the flag; this is a template quirk, documented in the plugin README.
- `npm run check` (`tsc --noEmit` against `vendetta-types`, the lineage's own type package): **exit 0, no errors.** (Two type gaps in vendetta-types itself, the Forms surface and the HTTP module's `del`, are handled with explicit casts/optional members in the port.)
- `npm run build` (`node build.mjs`, the official template's rollup pipeline): **"Successfully built Questify Mobile!"** Output: `dist/index.js` (15,403 bytes, minified IIFE referencing the `vendetta.*` globals) and `dist/manifest.json` with `main: "index.js"`, a sha256 `hash` of the bundle, and authors Etorix (94597845868355584) and Talya (935942283214344302).
- Headless smoke check: the bundle parses and evaluates in Node with stub `vendetta` globals without throwing, and contains the quest endpoints (`/quests/`, `video-progress`, `heartbeat`, `claim-reward`).

### Verified vs unverified

**Verified:** the lineage's maintenance state and plugin format (from the projects' own repos and docs, cited above); the quest protocol bodies and pacing (from Venus's shipped, working mobile code and the desktop source, cross-checked against Endcord's types and a published Kettu plugin); the plugin compiles clean against the lineage's types and bundles into the exact installable format.

**Unverified (needs a real phone):** every runtime Metro find (`QuestStore` by store name, the HTTP module by props) against a current Discord mobile build; whether Revenge's and Kettu's current builds expose identical `@vendetta/*` surfaces for the settings components used; whether Discord credits this plugin's video reports identically to Venus's (same bodies, but Venus runs as in-bundle code, not as a plugin); heartbeat behaviour (expected 401, per Venus, but not observed); foreground/background effects on enrollment and video crediting; iOS entirely. The plugin is written so any failed find disables only its own feature and logs, but "degrades gracefully" is itself only verified by code inspection, not by running it.

---

## 5. Install instructions

### Android (Revenge, primary)

1. Install Revenge with Revenge Manager (non-root) or RevengeXposed (root), from `github.com/revenge-mod`.
2. Build this plugin (above) and host the `dist/` folder at any static HTTPS URL (a GitHub Pages site is the usual choice). The folder must serve `manifest.json` and `index.js` side by side.
3. In Discord (with Revenge loaded): Settings, Plugins, tap +, paste the hosted folder URL (or the full `manifest.json` URL). Install, then enable **Questify Mobile**.
4. Open the plugin's settings: review auto enroll / auto complete (on), auto claim (off), speed mode, and the quest list. Tap "Run a scan now" for the first pass.

### Android (Kettu)

Same plugin URL flow: install Kettu with KettuManager (non-root) or KettuXposed (root) from Codeberg (`codeberg.org/cocobo1/Kettu`), then Settings, Plugins, add the URL, enable. Bunny's old manager flow is equivalent on legacy Bunny.

### iOS (honest version)

There is no Revenge for iOS (Android only). The only lineage path on iOS is **Kettu via KettuTweak**, which needs a jailbreak or a sideloaded, patched Discord IPA (the old BTLoader builds are discontinued). If Kettu is running, the plugin installs by the same URL flow. This path is untested, depends on sideload tooling outside this project's control, and may break with any Discord update. If the phone is not jailbroken and not sideloading, there is currently no working way to run this plugin on iOS.

---

## 6. Top risks

1. **Account risk is real.** Automating quests can violate Discord's Terms of Service; Discord operates an account-wide quest suspension (`isQuestAccessSuspended`, which the engine checks and idles on) and Venus's own footnote warns that "Discord may pause Quests on accounts that complete them automatically." This is Talya's account and his call; the plugin defaults are the most conservative of the three references (no claiming, no heartbeats).
2. **Heartbeat completion probably does not work from a plugin.** The one feature that needs client-identity spoofing is the one a plugin structurally cannot do. It is shipped experimental and off; expect 401s. If Play/Activity completion on mobile is ever a hard requirement, the honest route is a Venus-style native patch, not a plugin.
3. **Foreground blindness.** Venus only enrolls and runs video while Discord is on screen, because background requests are stamped `client_app_state: "background"` and a real tap or player never produces that. The Vendetta plugin API exposes no reliable app-state hook, so this port cannot enforce it; background enrollments may be refused or flagged, and background video reports may simply not be credited (the engine reads progress back from the server, so the failure mode is wasted cycles and eventual stall backoff, not corrupt state). Keeping Discord open while it works is the practical workaround.
4. **Metro fragility.** Discord renames and reshapes internal modules constantly (Venus addresses them by numeric Hermes id per app build for a reason). Every find here is defensive, but a Discord update can still silently disable the store path (REST fallback covers listing) or the HTTP module (nothing covers that; the plugin would log and idle).
5. **Sealed enrollment metadata is null.** Sponsored quests may require the ad decision and sealed metadata Venus fills from QuestDataUtils. If Discord starts enforcing them, enrollment of sponsored quests from this plugin will fail while organic quests keep working; the backoff logic treats those as refusals, not crashes.
6. **Lineage churn.** The lineage has died twice already (Vendetta, then Bunny) and its centre moved twice in two years (Bunny, then Revenge/Kettu, with Rain in beta). The Vendetta format has survived every transition so far, which is why the port targets the format rather than one client, but there is no guarantee the next transition keeps it.
7. **Build tooling age.** The official plugin template's dependency set is from 2023 (rollup 3, swc 1.3) and already needs `--legacy-peer-deps`. It builds today; it will not build forever without maintenance.

---

## 7. Sources

- Revenge: https://github.com/revenge-mod/revenge-bundle (README, `src/core/vendetta/plugins.ts`, `src/lib/addons/plugins`), https://revenge-mod.github.io
- Kettu: https://codeberg.org/cocobo1/Kettu ; docs https://github.com/kettubot/kettu-docs
- Bunny: https://github.com/bunny-mod/Bunny ; Vendetta: https://github.com/vendetta-mod/Vendetta (archived) ; plugin template: https://github.com/vendetta-mod/plugin-template
- Venus Patches: https://github.com/VenusIsJaded/Venus-Patches (`patches-list.json` "Complete Quests automatically"; quest engine in `patches/src/main/resources/venus/bootstrap.js`, quest section from the "Quest Completer" comment block; native hook referenced from `patches/src/main/kotlin/app/venus/patches/DiscordPatches.kt`)
- Endcord: https://github.com/sparklost/endcord (no quest code, verified by full search of a local clone); https://github.com/Endcord/Endcord (`packages/discord-types/enums/quests.ts`, `packages/discord-types/src/stores/QuestStore.d.ts`)
- Desktop Questify port: ~/workspace/questify-port/questify-universal (`utils/completion.ts`, `utils/fetching.ts`, `utils/questStore.ts`, `native.ts`, `types/quest.ts`); upstream: https://github.com/Equicord/Equicord/tree/main/src/equicordplugins/questify
- Working Kettu plugin precedent: https://github.com/Hetart234/orb-quest-plugin
- Lineage status cross-check: https://github.com/Discord-Client-Encyclopedia-Management/Discord3rdparties

---

## v1.1.0 additions

Added 2026-12-08, in `questify-mobile-v1.1.0/` (a copy of the 1.0.0 tree; the 1.0.0 folder is untouched). Version bumped to 1.1.0 in `manifest.json` and `package.json` (minor feature bump). No quest behaviour, endpoint, or existing settings key changed; one new settings key, `debugMode`, default off.

### Debug mode (`debugMode`, default off)

- New `debug()` logger in `src/api.ts`, gated by the setting. The gate is a module flag pushed in by `settings.ts` (`setDebugEnabled`, called on every settings read and write), because `settings.ts` imports `api.ts` and the reverse import would be circular. While off, `debug()` is a complete no-op; info/warn/error behaviour is unchanged.
- Call sites: engine scan summaries (quest count, all automation flags), per quest skip reasons (expired, in backoff with remaining seconds, already claimed, no phone-completable task), a quest already running, enroll attempts and results, claim results, per report video progress (reported seconds, target, ok), per beat heartbeat results (status, credited progress, completed), every REST POST result (`POST <url> -> HTTP <status>`), quest fetch source and count (QuestStore vs each REST URL), executable path lookups, successful defensive module finds, and every step of the update check.
- Ring buffer: the last 200 log entries (all levels, debug included while on) are kept in memory in `api.ts`, formatted `HH:MM:SS LEVEL message`. In memory only: it dies with the plugin and is never persisted.
- Diagnostics section (settings page, only rendered while debug mode is on): plugin version and name, tracked quest count from the most recent scan or listing (`getTrackedQuestCount()` in `engine.ts`), a one line settings summary, a refresh row (the buffer is not reactive, so the section re-reads on demand), the last 50 log lines as a text block in the scrolling settings page, and a "Copy diagnostics" row that copies version, counters, settings summary and those 50 lines. The copy row is hidden when the client does not expose a Clipboard module (`findByProps("setString")`, probed quietly); a failed copy reports by toast instead of throwing.

### Update check

- New `src/updates.ts`: `PLUGIN_VERSION = "1.1.0"` constant, `REMOTE_MANIFEST_URL` pointing at this plugin's own distributed manifest, `https://raw.githubusercontent.com/Talya1412/completeDiscordQuest/main/kornolquest-mobile/dist/manifest.json`, and `checkForUpdates()`, which never throws.
- Manual: a "Check for updates" row in a new Updates settings section fetches the remote manifest, compares versions numerically, and shows the outcome in place: up to date, or the newer version with the instruction to re-add or refresh the plugin in the client's plugin manager (updating is the client's job; a plugin cannot update itself). Every failure (no `fetch` in the client build, network down, non-200, bad JSON, missing version field) collapses to one friendly message: "Couldn't check for updates. Check your connection and try again."
- Automatic: exactly one silent check at plugin start (`index.ts` onLoad). Its result goes to the log and, in detail, to the debug log; the user is toasted only when a newer version exists, and at most once per start (module flag). No background or periodic checks: Vendetta-lineage clients already re-fetch plugin URLs and compare manifest hashes in their plugin managers, so a plugin-side poller would only duplicate that.
- Hash comparison limit, stated plainly: the check compares VERSIONS, not bundle hashes. The `hash` in `dist/manifest.json` is a sha256 of the built bundle computed at build time, so a running bundle cannot know its own hash (it would have to contain a hash of itself). The remote hash is fetched and written to the debug log; it is the value the client itself compares when the user refreshes the plugin.

### Verification for 1.1.0

- `npm run check` (tsc --noEmit): exit 0, no errors.
- `npm run build`: success; `dist/manifest.json` shows name "KornolQuest Mobile", version "1.1.0", authors only Talya, with a fresh bundle hash.
- `dist/index.js` contains the version constant, the remote manifest URL, the debug channel and the diagnostics UI strings, and evaluates headlessly under stub `vendetta.*` globals.
- Still unverified, same as 1.0.0: everything that needs a real device. Whether debug lines appear in the client's log viewer, whether the settings diagnostics section renders as expected on Revenge/Kettu form components, whether a Clipboard module is actually findable on current builds (the copy row hides itself if not), whether the remote manifest fetch succeeds from inside the app, and the once-per-start toast. The update check also only becomes meaningful once the 1.1.0 `dist/` is what the repo's `main` branch serves at the checked URL.
