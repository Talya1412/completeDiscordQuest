# Changelog

All notable changes to KornolQuest are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.1.1] - 2026-12-08

### Changed

- The repository moved from Talya1412/completeDiscordQuest to Talya1412/KornolQuest. All update, installer and documentation URLs now use the new name. No behaviour changes.

## [1.1.0] - 2026-12-08

### Added

- Auto update on desktop: the plugin checks this repository on start and every 6 hours, and on source checkout installs it can download, hash verify and apply an update itself, with backups and rollback on failure. New Updates section in the settings, with a Check for updates now button and an Auto Update toggle.
- Debug mode on desktop and mobile: verbose logging of quest scan decisions, skip reasons, patch and fetch results and update steps, plus Copy debug info and Clear debug log actions in the settings.
- Update check in KornolQuest Mobile settings, with a silent check on plugin start.

### Changed

- KornolQuest Mobile is now at version 1.1.0 as well, in step with the desktop plugin.

## [1.0.0] - 2026-12-08

The first release under the KornolQuest name.

### Added

- KornolQuest Mobile: a separate port for Revenge and Kettu on Android, built to the Vendetta plugin spec, covering quest listing, auto enroll, video quest completion and claiming. Play and activity heartbeats are experimental and off by default.

### Changed

- Renamed from Questify to KornolQuest. Because the plugin name is its settings namespace, existing settings reset once on upgrade; old settings data is not deleted, the renamed plugin simply does not read it.
- Settings interface redesigned: grouped sections with helper text, a status summary row, consistent switches, and the dangerous automation options separated at the bottom behind their unlock gates. No settings keys were renamed or removed, and no defaults changed.

### Notes

- Verified in Vencord and Equicord with a full TypeScript check (0 errors), standalone builds, and the Vencord web build, covering Windows, macOS and Linux.

## Legacy

This repository started as **completeDiscordQuest**, a Vencord plugin that auto completed Discord quests. Discord changed its internals, the plugin was not updated, and quest completion broke.

The working replacement began as a universal port of Questify, released under the Questify name:

- **v2.0.0** (2026-12-07): the universal port, one folder running on Vencord, Equicord and Vesktop.
- **v3.0.0** (2026-12-08): redesigned settings interface and the first mobile port.

Those releases stay in the release history under their original tags. From 1.0.0 on, the project is KornolQuest, versioned with `kornolquest-v` tags, and the legacy plugin files are kept in the repository only for reference.

[1.1.0]: https://github.com/Talya1412/completeDiscordQuest/releases/tag/kornolquest-v1.1.0
[1.0.0]: https://github.com/Talya1412/completeDiscordQuest/releases/tag/kornolquest-v1.0.0
