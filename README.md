# CompleteDiscordQuest, replaced by KornolQuest

> The original CompleteDiscordQuest plugin in this repository no longer works. Discord changed its internals and the plugin was not updated, so quest completion broke. The working replacement lives in the [`questify/`](questify/) folder of this repository: a universal quest plugin named KornolQuest (in the [`kornolquest/`](kornolquest/) folder) that builds and runs on Vencord, Equicord and Vesktop.

## KornolQuest

KornolQuest enhances Discord Quests: it can auto enroll and auto complete quests, filter and sort the quest list, show reward claim deadlines, notify you about new and completed quests, and remove quest annoyances such as sponsored banners and promos, up to disabling Quests entirely.

KornolQuest is a port of [Questify](https://github.com/Equicord/Equicord/tree/main/src/equicordplugins/questify) from the Equicord project, originally written by Etorix and contributors. The upstream version only runs inside Equicord because it uses Equicord only APIs. KornolQuest replaces those dependencies with equivalents that exist in every Vencord family client, so the same folder works as a userplugin on:

- Vencord
- Equicord
- Vesktop (covered by the Vencord build)

KornolQuest version 1.0.0, the first release under this name (the earlier Questify named releases stay in the release history). Verified on 2026-12-08: the settings interface was redesigned to be cleaner and clearer (grouped sections, a status summary, consistent switches, dangerous options separated at the bottom), and the plugin passes a full TypeScript check plus standalone and web builds in both Vencord and Equicord, on Windows, macOS and Linux. On the web client every feature works except Achievement in Activity auto completion and the DevTools window, which need the desktop native helper and turn themselves off cleanly. Quest logic, settings and user interface behaviour are unchanged from upstream; every compatibility change is marked with a `PORT:` comment in the source. See [PORT_REPORT.md](PORT_REPORT.md) and [RENAME_REPORT.md](RENAME_REPORT.md) for the full dependency mapping and known limitations.

Auto complete is opt in and off by default, behind a dangerous settings gate, because automating quests can violate Discord's Terms of Service. Use at your own risk.

## Mobile version

A separate mobile port lives in the [`kornolquest-mobile/`](kornolquest-mobile/) folder, built to the Vendetta plugin spec that Revenge, Kettu and Bunny load. It covers quest listing, auto enroll, video quest completion and claiming from a phone. Play and activity quest heartbeats from a phone are refused by Discord for most accounts (Discord only credits them from a desktop identity, which a plugin cannot impersonate), so that part is experimental and off by default. See [MOBILE_REPORT.md](MOBILE_REPORT.md) for the full research, the feature matrix and install instructions. The mobile build is type checked and built, but has not yet been run on a real device.

## Installation

1. Install Vencord or Equicord from source, following that client's own guide.
2. Copy the `kornolquest/` folder from this repository into the client's `src/userplugins/` folder.
3. Build and inject the client (`pnpm build`, then `pnpm inject`).
4. In Discord, open Settings, then Plugins, and enable KornolQuest. It also needs the ServerListAPI plugin, which ships with both clients.
5. Configure KornolQuest in its plugin settings. Nothing is automated until you turn it on.

## Features

- Auto enroll and auto complete for Watch Video, Watch Video on Mobile, Play Activity, Play on Desktop, Play on PlayStation, Play on Xbox, and Achievement in Activity quest types
- Simultaneous or staggered sequential completion, with resume of interrupted auto completes
- Video options: complete quicker, prevent pausing, play mobile video quests on desktop
- Filtering by reward type, task type, and name terms, plus a per quest ignore list
- Sound notifications for completed, new, and newly excluded quests
- Server list Quest button with badge and configurable click actions
- Quest tile colours, sorting, and remembered filters
- Annoyance removal: sponsored banner, promos and badges, or Quests disabled entirely
- Reward claim deadlines shown on quest cards

KornolQuest has no captcha solving. The legacy plugin's captcha support is gone with the legacy plugin.

## Credits and license

KornolQuest is a port by Talya of Questify by Etorix and contributors, taken from the [Equicord project](https://github.com/Equicord/Equicord). All original copyright headers are preserved in the source files. This repository is an unofficial port and mirror, not affiliated with Equicord or Vencord.

Licensed under GPL-3.0-or-later, the same license as upstream. See [LICENSE](LICENSE).

## Legacy

The original CompleteDiscordQuest files are still in the repository root (index.tsx, settings.ts, stores.ts, and the components, handlers, types and utils folders). They are unmaintained and broken with current Discord; they are kept only for reference. Use `kornolquest/` instead.
