/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import type { PluginNative } from "@utils/types";

import { getKornolQuestSettings } from "../settings/access";
import { getIgnoredQuestIDs } from "../settings/ignoredQuests";
import { getActiveAutoCompletes } from "./completion";
import { getKornolQuestLogBuffer } from "./logging";
// PORT: QuestStore is not exported from "@webpack/common" on plain Vencord; utils/questStore looks it up on both clients.
import { QuestStore } from "./questStore";
import { getUpdateState, isNativeUpdaterAvailable } from "./updater";
import { KORNOLQUEST_VERSION } from "./version";

// PORT: the native helper only exists in desktop (Electron) builds.
const KornolQuestNative = VencordNative?.pluginHelpers?.KornolQuest as PluginNative<typeof import("../native")> | undefined;

// Best effort client detection for diagnostics. Equicord exposes its own
// native bridge next to Vencord's; the web build has no desktop bridge at
// all. This is a heuristic for support reports, not a behaviour switch.
export function detectClient(): string {
    const globalScope = globalThis as Record<string, unknown>;

    if (typeof globalScope.EquicordNative !== "undefined") {
        return "Equicord (desktop)";
    }

    if (IS_WEB) {
        return "Web";
    }

    if (IS_DISCORD_DESKTOP) {
        return "Vencord or Vesktop (desktop)";
    }

    return "Unknown";
}

export function buildDebugInfo(): string {
    const settings = getKornolQuestSettings();
    const update = getUpdateState();
    const lastLogs = getKornolQuestLogBuffer().slice(-50);

    const lines: string[] = [
        "KornolQuest debug info",
        `Version: ${KORNOLQUEST_VERSION}`,
        `Client: ${detectClient()}`,
        `Native helper: ${KornolQuestNative ? "available" : "unavailable"} (quest completion: ${typeof KornolQuestNative?.complete === "function" ? "yes" : "no"}, self update: ${isNativeUpdaterAvailable() ? "yes" : "no"})`,
        `Debug mode: ${settings.debugMode ? "on" : "off"}`,
        `Auto update: ${settings.autoUpdate ? "enabled" : "disabled"}`,
        `Last update check: ${update.lastCheckedAt ? new Date(update.lastCheckedAt).toISOString() : "never"} (status: ${update.status}${update.remoteVersion ? `, remote version: ${update.remoteVersion}` : ""})`,
        `Quests in store: ${QuestStore.quests.size}, excluded: ${QuestStore.excludedQuests.size}, ignored: ${getIgnoredQuestIDs().length}, active auto completes: ${getActiveAutoCompletes().length}`,
        "",
        `--- Last ${lastLogs.length} log entries ---`,
        ...lastLogs.map(entry => `[${entry.time}] [${entry.level}] [${entry.source}] ${entry.text}`),
    ];

    return lines.join("\n");
}
