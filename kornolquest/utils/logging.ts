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

import { normalizeQuestName } from "./filtering";
import { QUEST_PAGE } from "./ui";

const LOG = new Logger("KornolQuest");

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
    debug(source: string, ...args: unknown[]): void { emitKornolQuestLog("debug", source, ...args); },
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
