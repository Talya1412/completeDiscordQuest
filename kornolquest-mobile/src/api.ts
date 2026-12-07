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

// ---------------------------------------------------------------------------
// Logging, with an in-memory ring buffer and a gated debug channel.
//
// Every log call (info / warn / error, and debug while debug mode is on) is
// also formatted into a ring buffer holding the last 200 entries, which the
// settings page diagnostics section renders and can copy out. The buffer
// lives only in memory: it is a debugging aid, not a persistent log, and it
// dies with the plugin.
//
// The debug gate is a plain module flag, NOT a settings import: settings.ts
// imports this file, so this file must never import settings.ts (circular
// import). settings.ts pushes the stored value in via setDebugEnabled()
// every time settings are read or written.
// ---------------------------------------------------------------------------

const LOG_BUFFER_LIMIT = 200;
const logBuffer: string[] = [];
let debugEnabled = false;

export function setDebugEnabled(enabled: boolean): void {
    debugEnabled = !!enabled;
}

export function isDebugEnabled(): boolean {
    return debugEnabled;
}

/** Snapshot of the ring buffer, oldest first. Returns a copy. */
export function getLogBuffer(): string[] {
    return [...logBuffer];
}

function formatArg(arg: any): string {
    if (typeof arg === "string") return arg;
    if (arg instanceof Error) return `${arg.name}: ${arg.message}`;
    try {
        const text = JSON.stringify(arg);
        return text === undefined ? String(arg) : text;
    } catch {
        try { return String(arg); } catch { return "[unprintable]"; }
    }
}

function pushToBuffer(level: string, args: any[]): void {
    try {
        const now = new Date();
        const pad = (n: number) => String(n).padStart(2, "0");
        const stamp = `${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`;
        logBuffer.push(`${stamp} ${level} ${args.map(formatArg).join(" ")}`);
        while (logBuffer.length > LOG_BUFFER_LIMIT) logBuffer.shift();
    } catch { /* the buffer must never break logging */ }
}

export const log = {
    info: (...args: any[]) => { pushToBuffer("INFO", args); try { logger.log("[KornolQuest]", ...args); } catch { /* logging must never throw */ } },
    warn: (...args: any[]) => { pushToBuffer("WARN", args); try { logger.warn("[KornolQuest]", ...args); } catch { /* see above */ } },
    error: (...args: any[]) => { pushToBuffer("ERROR", args); try { logger.error("[KornolQuest]", ...args); } catch { /* see above */ } },
};

/**
 * Verbose debug logging, gated by the debugMode setting (synced through
 * setDebugEnabled). A complete no-op while debug mode is off, so call
 * sites can sprinkle debug() calls freely: engine scan decisions, per
 * quest skip reasons, enroll and progress results, update check steps.
 */
export function debug(...args: any[]): void {
    if (!debugEnabled) return;
    pushToBuffer("DEBUG", args);
    try { logger.log("[KornolQuest][debug]", ...args); } catch { /* see above */ }
}

function safeFind<T>(what: string, fn: () => T | undefined, quiet = false): T | null {
    try {
        const found = fn();
        if (found == null) {
            if (!quiet) log.warn(`${what} not found in this client build; dependent features disabled.`);
            return null;
        }
        debug(`module found: ${what}`);
        return found;
    } catch (error) {
        if (!quiet) log.warn(`${what} lookup threw; dependent features disabled.`, error);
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

/**
 * Clipboard, for the diagnostics copy button. React Native's Clipboard
 * module (setString) is what Discord's app and the client mods expose;
 * not every build surfaces it to plugins, so this is probed quietly and
 * the settings page hides the copy button when it is unavailable.
 */
interface ClipboardShape { setString?: (text: string) => any }

let clipboardModule: ClipboardShape | null | undefined;
function getClipboard(): ClipboardShape | null {
    if (clipboardModule === undefined) {
        clipboardModule = safeFind<ClipboardShape>("Clipboard module (findByProps setString)", () => findByProps("setString"), true);
    }
    return clipboardModule ?? null;
}

export function isClipboardAvailable(): boolean {
    const clipboard = getClipboard();
    return !!clipboard && typeof clipboard.setString === "function";
}

export function copyToClipboard(text: string): boolean {
    const clipboard = getClipboard();
    if (!clipboard || typeof clipboard.setString !== "function") return false;
    try {
        clipboard.setString(text);
        return true;
    } catch (error) {
        log.warn("Copying to the clipboard failed", error);
        return false;
    }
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
