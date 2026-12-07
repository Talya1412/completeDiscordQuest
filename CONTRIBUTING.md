# Contributing to KornolQuest

Thanks for helping improve KornolQuest. This guide covers the setup for both the desktop plugin and the mobile port, and the few rules that keep the plugin portable across clients.

## Ground rules

- KornolQuest is GPL-3.0-or-later. Contributions are accepted under the same license.
- The plugin must keep working on Vencord, Equicord and Vesktop, plus the Vencord web build. A change that only works in one client is not ready.
- Never rename or remove an existing settings key. Users keep their settings between versions, and a renamed key silently resets their setup. Adding new keys with sensible defaults is fine.
- Mark every client specific workaround with a `PORT:` comment explaining what it replaces and why.
- No em dash or en dash characters in docs or user facing strings.

## Desktop development setup

You need git, Node.js 18 or newer, and pnpm (via Corepack is fine).

1. Clone a client to develop against, for example Vencord:

   ```bash
   git clone https://github.com/Vendicated/Vencord
   cd Vencord
   pnpm install
   ```

   Equicord works the same way with its own repository.

2. Copy the plugin into the client:

   ```bash
   cp -r /path/to/completeDiscordQuest/kornolquest src/userplugins/kornolquest
   ```

3. Build and check:

   ```bash
   pnpm build
   pnpm exec tsc --noEmit
   ```

   The TypeScript check must finish with zero errors, in both Vencord and Equicord, before a pull request is ready. `pnpm buildWeb` must also pass so the web build keeps degrading gracefully where the native helper is missing.

4. Inject and run Discord, then enable KornolQuest and ServerListAPI.

Turn on Debug Mode in the plugin settings while developing. It logs quest scan decisions, skip reasons, patch results and update steps, and the Copy debug info button collects everything a bug report needs.

## Mobile development setup

The mobile port in `kornolquest-mobile/` is a Vendetta spec plugin for Revenge, Kettu and Bunny.

```bash
cd kornolquest-mobile
npm install --legacy-peer-deps
npm run check
npm run build
```

Test on a real device when you can. Heartbeat based completion is experimental on mobile and expected to be refused for most accounts, so do not present it as guaranteed in docs or release notes.

## Versioning

KornolQuest follows semantic versioning:

- Patch (1.1.1): bug fixes only.
- Minor (1.2.0): new features, backward compatible.
- Major (2.0.0): changes that force users to set the plugin up again, for example a plugin rename.

The desktop version constant lives in `kornolquest/utils/version.ts`, the mobile version in `kornolquest-mobile/manifest.json` and `package.json`. When the desktop version changes, regenerate `kornolquest/update.json` so the auto updater can verify downloads:

```bash
node kornolquest/gen_update_manifest.mjs
```

Add a CHANGELOG.md entry for every user facing change.

## Pull requests

- One topic per pull request, with a short description of the behaviour change.
- Say which clients you built and tested on, and paste the TypeScript check result.
- For bug fixes, link the issue and include debug info from a build with Debug Mode on when possible.
- Keep the diff focused. Formatting only changes belong in their own pull request.

## Reporting bugs

Use the bug report template and include your client, your KornolQuest version, and the output of Copy debug info from the plugin settings (with Debug Mode on). Never post account tokens, cookies or other login data.
