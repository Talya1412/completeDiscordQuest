# AGENTS.md

Instructions for any AI coding agent working in this repository, whoever operates it. Human contributors should read CONTRIBUTING.md; this file is the short, strict version for agents.

## What this project is

KornolQuest is a Discord quest automation plugin, ported from Questify (Equicord project, GPL-3.0-or-later). Two deliverables:

- `kornolquest/`: desktop userplugin for the Vencord family (Vencord, Equicord, Vesktop) plus the Vencord web build. TypeScript and TSX.
- `kornolquest-mobile/`: Vendetta spec plugin for Revenge, Kettu and Bunny on Android. TypeScript, bundled with Rollup.

`legacy/` is the original completeDiscordQuest plugin, kept for reference. Do not modify it unless asked. `docs/` holds engineering reports. `install/` holds the one command installers.

## Hard rules

1. Portability first. Desktop code must build and run on Vencord AND Equicord AND the web build. Do not use a client specific API without a guarded fallback. The web build has no native helper; any native call must degrade to a no-op or a notification, never a crash.
2. Never rename or remove a settings key, and never change a default in a way that surprises existing users. The plugin name and its settings namespace are frozen as KornolQuest; renaming resets every user.
3. Mark every portability adaptation with a `PORT:` comment saying what it replaces and why.
4. Keep the GPL copyright headers at the top of source files exactly as they are, and do not change the plugin author metadata.
5. No em dash or en dash characters in code strings, docs or comments. Use commas, colons or periods.
6. Do not touch Discord quest concepts when renaming things: QuestStore, quest types and Discord API fields keep their real names.
7. Mobile heartbeat completion is experimental and refused for most accounts. Never describe it as reliable in code strings or docs.

## Build and verify

Desktop, inside a Vencord checkout with the plugin copied to `src/userplugins/kornolquest/`:

```bash
pnpm exec tsc --noEmit
pnpm build
pnpm buildWeb
```

Repeat the first two inside an Equicord checkout. All must exit 0 with zero TypeScript errors before work is called done. If your environment has no live Discord client, runtime behaviour inside Discord cannot be verified; report exactly what you did verify instead of claiming runtime success.

Repository checks from the repo root (also run in CI):

```bash
node tests/verify.mjs
node --experimental-strip-types --test tests/semver.test.mjs
```

Mobile, inside `kornolquest-mobile/`:

```bash
npm install --legacy-peer-deps
npm run check
npm run build
```

## Versioning and releases

Semantic versioning: patch for fixes, minor for backward compatible features, major only for changes that force users to set up again. Desktop version constant: `kornolquest/utils/version.ts`. Mobile version: `kornolquest-mobile/manifest.json` and `package.json`, kept in sync. After any desktop version change, regenerate the updater manifest and commit it:

```bash
node kornolquest/gen_update_manifest.mjs
```

`kornolquest/update.json` lists the sha256 of every plugin file except itself; the auto updater refuses files whose hash does not match, so a stale manifest breaks updates for everyone. Add a CHANGELOG.md entry for every user facing change. Release tags look like `kornolquest-v1.2.0`.

## Working style

- Make the smallest change that solves the task, and keep quest behaviour identical unless the task says otherwise.
- New settings go in the existing grouped settings structure, with short labels and helper text, dangerous automation behind the existing unlock gates.
- Log through the existing logger (`QL`); verbose detail goes through its debug level, which is gated by the Debug Mode setting.
- When you finish, report what you verified (exact commands and results) and what you could not verify.
