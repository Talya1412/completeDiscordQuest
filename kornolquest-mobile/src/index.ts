/*
 * Questify, a Discord client mod plugin
 * Copyright (c) 2026 Etorix and contributors
 * Mobile port by Talya
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// KornolQuest Mobile: auto enroll and auto complete Discord Quests inside
// mobile client mods of the Vendetta lineage. Primary target is Revenge
// (revenge-mod, the actively maintained Android continuation of Bunny);
// the same build installs on Kettu and on legacy Bunny / Vendetta,
// because all of them load the shared Vendetta plugin format
// (manifest.json + bundled index.js, @vendetta/* globals).
//
// Protocol: REST through the client's own authenticated HTTP module,
// shaped by three references: desktop Questify (internal QuestActions
// and QuestStore semantics), Endcord's discord-types (quest enums and
// store shape), and Venus's Morphe patch set, whose in-app quest
// completer proved the exact mobile request bodies and pacing.
// See MOBILE_REPORT.md in the project root for the full analysis.

import { log, notify } from "./api";
import { startEngine, stopEngine } from "./engine";
import { getSettings } from "./settings";
import { checkForUpdates } from "./updates";
import SettingsPage from "./Settings";

export default {
    onLoad: () => {
        try {
            // Reading settings also syncs the logger's debug gate.
            getSettings();
            startEngine();
            // One silent update check per start (1.1.0): the result goes
            // to the log (and the debug log in detail); the user is only
            // toasted if a newer version exists, at most once per start.
            // Updating itself is the client's job, via its plugin manager.
            void checkForUpdates({ notifyOnUpdate: true });
            notify("KornolQuest Mobile is on. It will enroll and complete quests in the background.");
        } catch (error) {
            // A plugin must never take the host app down with it.
            log.error("KornolQuest failed to start", error);
        }
    },
    onUnload: () => {
        try {
            stopEngine();
        } catch (error) {
            log.error("KornolQuest failed to stop cleanly", error);
        }
    },
    settings: SettingsPage,
};
