/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { showNotification } from "@api/Notifications";
import { Logger } from "@utils/Logger";
// PORT: plain Vencord's discord-types has no Quest types; they live in types/quest (copied from Equicord's discord-types).
import type { Quest } from "../types/quest";
import { NavigationRouter } from "@webpack/common/utils";

import { getKornolQuestSettings } from "../settings/access";
import { normalizeQuestName } from "./filtering";
import { QUEST_PAGE } from "./ui";

const LOG = new Logger("KornolQuest");

// Debug mode: QL.debug is a no-op unless the debugMode setting is on, so
// verbose instrumentation can stay in the code permanently without
// spamming the console for normal users. Every emitted entry (all levels)
// is also kept in a small in-memory ring buffer for the diagnostics copy
// action in the Developer settings section.
export interface KornolQuestLogEntry {
    time: string;
    level: string;
    source: string;
    text: string;
}

const LOG_BUFFER_LIMIT = 200;
const logBuffer: KornolQuestLogEntry[] = [];

export function isDebugModeEnabled(): boolean {
    try {
        return getKornolQuestSettings().debugMode === true;
    } catch {
        return false;
    }
}

export function getKornolQuestLogBuffer(): readonly KornolQuestLogEntry[] {
    return logBuffer;
}

export function clearKornolQuestLogBuffer(): void {
    logBuffer.length = 0;
}

function formatLogArg(arg: unknown): string {
    if (typeof arg === "string") {
        return arg;
    }

    if (arg instanceof Error) {
        return arg.stack ?? `${arg.name}: ${arg.message}`;
    }

    try {
        const seen = new WeakSet<object>();

        return JSON.stringify(arg, (_key, value: unknown) => {
            if (typeof value === "bigint") {
                return `${value}n`;
            }

            if (value != null && typeof value === "object") {
                if (seen.has(value)) {
                    return "[circular]";
                }

                seen.add(value);
            }

            return value;
        }) ?? String(arg);
    } catch {
        return String(arg);
    }
}

function pushLogEntry(level: string, source: string, args: unknown[]): void {
    logBuffer.push({
        time: new Date().toISOString(),
        level,
        source,
        text: args.map(formatLogArg).join(" "),
    });

    if (logBuffer.length > LOG_BUFFER_LIMIT) {
        logBuffer.splice(0, logBuffer.length - LOG_BUFFER_LIMIT);
    }
}

export function getFormattedNow(): string {
    return new Date().toLocaleString(undefined, {
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hour12: true,
    }).replace(",", "");
}

function getKornolQuestLogPrefix(source: string): string {
    return `[${getFormattedNow()}] [${source}]\n`;
}

function emitKornolQuestLog(level: string, source: string, ...args: unknown[]): void {
    pushLogEntry(level, source, args);

    const prefix = args.length ? getKornolQuestLogPrefix(source) : getKornolQuestLogPrefix(source).trim();

    switch (level) {
        case "debug":
            LOG.debug(prefix, ...args);

            return;
        case "error":
            LOG.error(prefix, ...args);

            return;
        case "info":
            LOG.info(prefix, ...args);

            return;
        case "warn":
            LOG.warn(prefix, ...args);

            return;
        default:
            LOG.log(prefix, ...args);

            return;
    }
}

export const QL = {
    log(source: string, ...args: unknown[]): void { emitKornolQuestLog("log", source, ...args); },
    info(source: string, ...args: unknown[]): void { emitKornolQuestLog("info", source, ...args); },
    warn(source: string, ...args: unknown[]): void { emitKornolQuestLog("warn", source, ...args); },
    error(source: string, ...args: unknown[]): void { emitKornolQuestLog("error", source, ...args); },
    // Verbose diagnostics only: emits (with the usual [KornolQuest]
    // logger prefix) when the debugMode setting is on, no-ops otherwise.
    debug(source: string, ...args: unknown[]): void {
        if (!isDebugModeEnabled()) {
            return;
        }

        emitKornolQuestLog("debug", source, ...args);
    },
};

export function notifyQuestCompletion(quest?: Quest): void {
    if (!quest) return;

    showNotification({
        title: "Quest Completed!",
        body: `The ${normalizeQuestName(quest)} Quest has completed.`,
        dismissOnClick: true,
        onClick: () => NavigationRouter.transitionTo(`${QUEST_PAGE}#${quest.id}`)
    });

    QL.log("NOTIFY_QUEST_COMPLETION", { quest });
}
