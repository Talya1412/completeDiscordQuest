<p align="center">
  <img src="assets/banner.png" alt="KornolQuest banner" width="100%">
</p>

<h1 align="center">KornolQuest</h1>

<p align="center">
  Discord Quests on autopilot: one plugin that auto enrolls and auto completes quests in the background, on every Vencord family client and on mobile.
</p>

<p align="center">
  <a href="https://github.com/Talya1412/completeDiscordQuest/releases/latest"><img src="https://img.shields.io/github/v/release/Talya1412/completeDiscordQuest?label=KornolQuest" alt="Latest release"></a>
  <img src="https://img.shields.io/badge/license-GPL--3.0-blue" alt="License: GPL-3.0">
  <img src="https://img.shields.io/badge/clients-Vencord%20%7C%20Equicord%20%7C%20Vesktop%20%7C%20Web-5865F2" alt="Clients: Vencord, Equicord, Vesktop, Web">
  <img src="https://img.shields.io/badge/mobile-Revenge%20%7C%20Kettu-7289DA" alt="Mobile: Revenge, Kettu">
</p>

## Quick install

### Option 1: one command installer

Windows, PowerShell:

```powershell
irm https://raw.githubusercontent.com/Talya1412/completeDiscordQuest/main/install/install.ps1 | iex
```

macOS and Linux:

```bash
curl -fsSL https://raw.githubusercontent.com/Talya1412/completeDiscordQuest/main/install/install.sh | bash
```

The installer fetches the plugin, places it in your client's `src/userplugins/` folder, builds and injects. If you prefer to see what runs first, open [install/install.ps1](install/install.ps1) or [install/install.sh](install/install.sh) and run it locally.

### Option 2: manual

1. Download `kornolquest.zip` from the [latest release](https://github.com/Talya1412/completeDiscordQuest/releases/latest).
2. Unzip it into your client's `src/userplugins/` folder, so you end up with `src/userplugins/kornolquest/`.
3. Build and inject: `pnpm build`, then `pnpm inject`.
4. In Discord, open Settings, then Plugins, and enable **KornolQuest** and **ServerListAPI** (ServerListAPI ships with both Vencord and Equicord).
5. Configure KornolQuest in its plugin settings. Nothing is automated until you turn it on.

### Option 3: mobile

On Android, open the plugin manager in **Revenge** or **Kettu** and add this URL:

```
https://raw.githubusercontent.com/Talya1412/completeDiscordQuest/main/kornolquest-mobile/dist/
```

The client fetches `manifest.json` and `index.js` from that address. Details and honest limitations are in [docs/MOBILE_REPORT.md](docs/MOBILE_REPORT.md).

## Features

**Automation**

- Auto enroll and auto complete for Watch Video, Watch Video on Mobile, Play Activity, Play on Desktop, Play on PlayStation, Play on Xbox, and Achievement in Activity quests
- Simultaneous or staggered sequential completion, with resume of interrupted runs
- Manual pause whenever you want automation to hold off
- Video options: complete quicker, prevent pausing, play mobile video quests on desktop

**Filtering and sorting**

- Filter by reward type, task type and name terms, with a per quest ignore list
- Quest tile colours, several sort orders, remembered filters
- Reward claim deadlines shown on quest cards

**Notifications**

- Sound and toast notifications for completed, new and newly excluded quests
- Server list Quest button with badge and configurable click actions

**Annoyance removal**

- Hide the sponsored banner, promos and badges, or disable Quests entirely

**Built in tooling**

- Auto update: checks this repository on start and every 6 hours, can apply updates itself on source installs
- Debug mode: verbose logs plus a one click Copy debug info block for bug reports

> **Honest limits.** KornolQuest has no captcha solving. On mobile, play and activity quest heartbeats are experimental: Discord credits them from a desktop identity, so they are refused for most accounts and stay off by default. The mobile build is type checked and bundled but not yet tested on a real device.

> **Caution.** Client mods and quest automation can violate Discord's Terms of Service. Auto complete is opt in and off by default, behind a dangerous settings gate. Use at your own risk.

## Clients and platforms

| Client | Windows | macOS | Linux | Notes |
| --- | --- | --- | --- | --- |
| Vencord | Yes | Yes | Yes | Full feature set |
| Equicord | Yes | Yes | Yes | Full feature set |
| Vesktop | Yes | Yes | Yes | Covered by the Vencord build |
| Vencord web | Yes | Yes | Yes | Reduced: Achievement in Activity and the DevTools window need the desktop native helper and turn themselves off cleanly |
| Revenge, Kettu (Android) | n/a | n/a | n/a | Separate mobile plugin, see Quick install option 3 |

Verified with a full TypeScript check (0 errors) and standalone builds in both Vencord and Equicord, plus the Vencord web build. There is no supported route for the stock Discord mobile app or for iOS.

## Updating

KornolQuest checks for a newer version on this repository when it starts and every 6 hours after that. The Updates section in the plugin settings shows the current version, the last check result, and a Check for updates now button.

On a source checkout install with a writable `src/userplugins/kornolquest/` folder, the plugin can apply an update itself: it downloads every file listed in `update.json`, verifies each one against its recorded sha256 hash before writing anything, keeps the previous files as `.bak` backups, and rolls back if anything fails. After applying, rebuild, reinject and restart the client, because userplugins are compiled into the client. On standalone and web installs there is no source folder to write to, so the plugin notifies you and links to the releases page instead.

To update manually, re-run the one command installer or replace the `kornolquest/` folder with the newest release and rebuild.

## Troubleshooting

Something not working? Turn on **Debug Mode** in the plugin settings (Developer section), reproduce the problem, then use **Copy debug info** and paste the result into a [bug report](https://github.com/Talya1412/completeDiscordQuest/issues/new/choose). It contains the plugin version, your client, native helper status, update status, quest counts and the last 50 log lines, which is usually enough to find the problem.

Background reading, in [docs/](docs/):

- [PORT_REPORT.md](docs/PORT_REPORT.md): how the Equicord only dependencies were replaced so one folder runs everywhere
- [V3_REPORT.md](docs/V3_REPORT.md): the settings interface redesign and the client and platform audit
- [RENAME_REPORT.md](docs/RENAME_REPORT.md): the rename to KornolQuest and exactly which stored settings reset because of it
- [V1_1_REPORT.md](docs/V1_1_REPORT.md): auto update and debug mode design
- [MOBILE_REPORT.md](docs/MOBILE_REPORT.md): the mobile port, its research and its limits

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) for the development setup, the portability rules and the pull request process.

## Credits and license

KornolQuest is by **Talya**. It is a port of [Questify](https://github.com/Equicord/Equicord/tree/main/src/equicordplugins/questify) by Etorix and contributors, from the [Equicord project](https://github.com/Equicord/Equicord). All original copyright headers are preserved in the source files. This repository is unofficial and is not affiliated with Equicord, Vencord or Discord.

Licensed under GPL-3.0-or-later, the same license as upstream. See [LICENSE](LICENSE). Release history is in [CHANGELOG.md](CHANGELOG.md).
