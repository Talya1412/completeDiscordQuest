# KornolQuest Mobile

Auto enroll and auto complete Discord Quests from your phone.

A mobile port of the desktop [Questify](https://github.com/Equicord/Equicord/tree/main/src/equicordplugins/questify) plugin by **Etorix** and contributors (GPL-3.0-or-later), ported to mobile by **Talya**. The quest protocol and pacing are additionally based on the Venus patch set's in-app quest completer and on Endcord's quest type definitions. See `MOBILE_REPORT.md` (in the parent project) for the full research report.

## Target clients

One build, the shared **Vendetta plugin format**, for the actively maintained members of the Vendetta lineage:

- **Revenge** (primary target): the actively maintained Android client mod, continuation of Bunny.
- **Kettu**: Bunny's continuation on Codeberg, Android and iOS.
- Legacy **Bunny** and **Vendetta** should also load it, but both are discontinued.

Desktop Vencord and Equicord cannot use this build; use the desktop Questify port for those.

## What it does

- Lists your current quests with progress (in the plugin settings page).
- Auto enrolls new quests, one at a time, soonest expiring first, with the same enrollment body a manual tap on the phone produces.
- Auto completes video quests (WATCH_VIDEO and WATCH_VIDEO_ON_MOBILE) at the real player's pace, which is the pace the server actually credits.
- Notifies you when a quest completes; auto claim is available but **off by default**, because both desktop Questify and Venus leave claiming to a manual tap.
- Experimental, off by default: Play and Activity quest heartbeats. Discord usually refuses play time reported with a phone identity, so this mostly does not work from a plugin; the report explains why.
- Stream quests are never automated. They need a real Go Live session.

Automating quests can violate Discord's Terms of Service, and Discord can pause quest access on accounts that complete quests automatically. Use at your own risk.

## Install

1. Build: `npm install --legacy-peer-deps`, then `npm run build`. This produces `dist/index.js` and `dist/manifest.json`.
2. Host the `dist/` folder anywhere static over HTTPS (GitHub Pages works well).
3. In Revenge or Kettu: open Settings, then Plugins, tap the add button, and paste the URL of the hosted folder (or of its `manifest.json`).
4. Enable KornolQuest Mobile, open its settings, and review the toggles. Nothing is automated until the plugin is enabled; auto enroll and auto complete are on by default, auto claim and heartbeats are off.

## Build and check

- `npm run check`: TypeScript check against `vendetta-types`.
- `npm run build`: rollup bundle in the exact format the clients install (sha256 hashed manifest, `main` rewritten to `index.js`).

## License

GPL-3.0-or-later, the same license as upstream Questify. All original copyright headers are preserved in the source files.
