---
name: kornolquest-development
description: Develop, verify and release the KornolQuest Discord quest plugin (desktop Vencord family userplugin and Vendetta spec mobile port). Use when adding features or settings, fixing quest automation bugs, porting changes between desktop and mobile, or cutting a release.
---

# KornolQuest development

Read `AGENTS.md` first; its hard rules override anything here.

## Layout

- `kornolquest/`: desktop plugin source. Entry `index.tsx`, settings in `settings/`, quest logic in `utils/`, native helper in `native.ts`.
- `kornolquest-mobile/`: mobile plugin. Engine in `src/engine.ts`, protocol in `src/quests.ts`, settings UI in `src/Settings.tsx`.
- `legacy/`: the original plugin, reference only.

## Add a setting

1. Add the key with a default in the desktop settings definition (`kornolquest/settings/def.ts`) or the mobile defaults (`kornolquest-mobile/src/types.ts`). Never rename an existing key.
2. Surface it in the existing grouped settings structure with a short label and helper text. Dangerous automation goes behind the existing unlock gates.
3. Read it through the existing settings store; log changes through the shared logger at debug level.

## Verify a change

Desktop, in a Vencord checkout with the plugin at `src/userplugins/kornolquest/`, then again in Equicord:

```bash
pnpm exec tsc --noEmit
pnpm build
pnpm buildWeb
```

Repository checks from the repo root:

```bash
node tests/verify.mjs
node --experimental-strip-types --test tests/semver.test.mjs
```

Mobile:

```bash
cd kornolquest-mobile && npm run check && npm run build
```

All checks must pass with zero errors. If no live Discord client is available, state that runtime behaviour is unverified.

## Cut a release

1. Bump versions: `kornolquest/utils/version.ts`, and for mobile `manifest.json` plus `package.json` together. Semantic versioning: patch for fixes, minor for features, major only for setup breaking changes.
2. Regenerate the updater manifest: `node kornolquest/gen_update_manifest.mjs`, then run `node tests/verify.mjs`.
3. Add a CHANGELOG.md entry.
4. Rebuild the release zip: the `kornolquest/` folder at zip root, all runtime files, no `.bak` files and no generator script.
5. Tag as `kornolquest-vX.Y.Z`, publish the release, attach the zip.
