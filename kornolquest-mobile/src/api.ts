/*
 * Questify, a Discord client mod plugin
 * Copyright (c) 2026 Etorix and contributors
 * Mobile port by Talya
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// Defensive access to Discord's internal modules and to client facilities.
//
// Every Discord-internal lookup goes through the helpers in this file and
// every helper can return null. Callers must treat a null module as
// "feature unavailable on this client build" and degrade gracefully:
// a Discord update renaming an internal module must never crash the plugin
// or the host app. This mirrors how the desktop port isolates its fragile
// webpack finds (see questify-universal/utils/questStore.ts), translated to
// the mobile Metro module system (@vendetta/metro).

import { logger } from "@vendetta";
import { findByProps, findByStoreName } from "@vendetta/metro";
import { showToast } from "@vendetta/ui/toasts";
import { showConfirmationAlert } from "@vendetta/ui/alerts";

export const log = {
    info: (...args: any[]) => { try { logger.log("[KornolQuest]", ...args); } catch { /* logging must never throw */ } },
    warn: (...args: any[]) => { try { logger.warn("[KornolQuest]", ...args); } catch { /* see above */ } },
    error: (...args: any[]) => { try { logger.error("[KornolQuest]", ...args); } catch { /* see above */ } },
};

function safeFind<T>(what: string, fn: () => T | undefined): T | null {
    try {
        const found = fn();
        if (found == null) {
            log.warn(`${what} not found in this client build; dependent features disabled.`);
            return null;
        }
        return found;
    } catch (error) {
        log.warn(`${what} lookup threw; dependent features disabled.`, error);
        return null;
    }
}

/**
 * Discord's internal HTTP module. In the mobile client this is the same
 * module the client itself uses for authenticated API calls: it attaches
 * the user's token and fingerprint headers, and takes RELATIVE urls such
 * as "/quests/@me" (it prefixes the API base itself).
 * Confirmed in the wild in published Kettu quest plugins, which call
 * findByProps("get", "post", "put") and then HTTP.get({ url: "/quests/user" }).
 */
export interface RestModule {
    get(options: { url: string; query?: Record<string, any>; retries?: number }): Promise<{ body: any; status: number; ok: boolean }>;
    post(options: { url: string; body?: any; retries?: number }): Promise<{ body: any; status: number; ok: boolean }>;
    put(options: { url: string; body?: any }): Promise<{ body: any; status: number; ok: boolean }>;
    del?(options: { url: string; body?: any }): Promise<{ body: any; status: number; ok: boolean }>;
}

let restModule: RestModule | null | undefined;
export function getRest(): RestModule | null {
    if (restModule === undefined) {
        restModule = safeFind<RestModule>("HTTP module (findByProps get/post/put)", () => findByProps("get", "post", "put"));
    }
    return restModule ?? null;
}

/**
 * Discord's Flux QuestStore, when the client build exposes it. The desktop
 * client keeps all quest state here (QuestStore.quests is a Map of
 * camelCase quest objects); the mobile client ships the same store, but
 * its exact method surface varies by app version, so every use is probed.
 */
export interface QuestStoreShape {
    quests?: Map<string, any> | Record<string, any>;
    excludedQuests?: Map<string, any> | Record<string, any>;
    getQuests?: () => any;
    getQuest?: (questId: string) => any;
}

let questStore: QuestStoreShape | null | undefined;
export function getQuestStore(): QuestStoreShape | null {
    if (questStore === undefined) {
        questStore = safeFind<QuestStoreShape>("QuestStore (findByStoreName)", () => findByStoreName("QuestStore"));
    }
    return questStore ?? null;
}

/** Toasts: a core @vendetta facility, still wrapped so a signature change degrades to logging. */
export function notify(message: string): void {
    try {
        if (typeof showToast === "function") {
            showToast(message);
            return;
        }
    } catch (error) {
        log.warn("showToast failed", error);
    }
    log.info("notify:", message);
}

/** Big, hard-to-miss alert for important events (quest completed). Best effort. */
export function alert(title: string, message: string): void {
    try {
        if (typeof showConfirmationAlert === "function") {
            showConfirmationAlert({ title, content: message, confirmText: "OK", onConfirm: () => {}, isDismissable: true } as any);
            return;
        }
    } catch (error) {
        log.warn("showConfirmationAlert failed", error);
    }
    notify(`${title}: ${message}`);
}
