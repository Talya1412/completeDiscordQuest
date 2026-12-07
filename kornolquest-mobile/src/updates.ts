/*
 * Questify, a Discord client mod plugin
 * Copyright (c) 2026 Etorix and contributors
 * Mobile port by Talya
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// Manual update check (added in 1.1.0).
//
// Vendetta-lineage clients (Revenge, Kettu, Bunny) own plugin updates:
// the client re-fetches the plugin's install URL and compares the sha256
// "hash" in the served manifest against the installed bundle, and only
// then offers or applies the update. A plugin cannot update itself, and
// this check does not try to. It only answers the user's question "am I
// on the latest version?" by fetching the manifest this plugin is
// distributed with and comparing versions.
//
// Two honest limits:
// - The comparison is by VERSION, not by bundle hash. The hash in
//   dist/manifest.json is computed over the built bundle at build time,
//   so a running bundle can never know its own hash (it would have to
//   contain a hash of itself). The remote hash is still fetched and
//   debug-logged; it is the value the client itself will compare when
//   the user refreshes the plugin in the plugin manager.
// - There are no automatic background checks. One silent check runs at
//   plugin start; its result goes to the debug log, and the user is
//   toasted at most once per start, only when a newer version exists.

import { debug, log, notify } from "./api";

/** This build's version. Must match manifest.json and package.json. */
export const PLUGIN_VERSION = "1.1.0";
export const PLUGIN_NAME = "KornolQuest Mobile";

/** The manifest this plugin is installed from (the repo's built dist). */
export const REMOTE_MANIFEST_URL = "https://raw.githubusercontent.com/Talya1412/completeDiscordQuest/main/kornolquest-mobile/dist/manifest.json";

export interface UpdateCheckResult {
    state: "up-to-date" | "update-available" | "error";
    localVersion: string;
    remoteVersion: string | null;
    /** Friendly, user-facing one-liner for the settings page. */
    message: string;
}

/** Numeric dotted-version comparison: -1 if a < b, 0 if equal, 1 if a > b. */
export function compareVersions(a: string, b: string): number {
    const parts = (v: string) => v.replace(/^v/i, "").split(".").map(part => {
        const n = parseInt(part, 10);
        return Number.isFinite(n) ? n : 0;
    });
    const pa = parts(a);
    const pb = parts(b);
    for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
        const diff = (pa[i] ?? 0) - (pb[i] ?? 0);
        if (diff !== 0) return diff < 0 ? -1 : 1;
    }
    return 0;
}

let toastedThisStart = false;

/**
 * Fetch the remote manifest and compare it with this build. Never
 * throws: every failure (no fetch in this client build, network down,
 * bad JSON, missing version field) becomes an "error" result with a
 * friendly message. With notifyOnUpdate set (the plugin-start check),
 * a newer version also raises exactly one toast per start.
 */
export async function checkForUpdates(options?: { notifyOnUpdate?: boolean }): Promise<UpdateCheckResult> {
    const fail = (reason: string): UpdateCheckResult => {
        debug(`update check: failed (${reason})`);
        return {
            state: "error",
            localVersion: PLUGIN_VERSION,
            remoteVersion: null,
            message: "Couldn't check for updates. Check your connection and try again.",
        };
    };

    try {
        debug(`update check: local version is ${PLUGIN_VERSION}`);
        if (typeof fetch !== "function") return fail("this client build exposes no fetch");
        debug(`update check: fetching ${REMOTE_MANIFEST_URL}`);
        const response = await fetch(REMOTE_MANIFEST_URL);
        if (!response || !response.ok) return fail(`HTTP ${response?.status ?? "no response"}`);
        const manifest = await response.json().catch(() => null);
        const remoteVersion = typeof manifest?.version === "string" ? manifest.version : null;
        if (!remoteVersion) return fail("remote manifest has no version field");
        debug(`update check: remote version is ${remoteVersion}, remote bundle hash is ${manifest?.hash ?? "none"}`);

        const comparison = compareVersions(remoteVersion, PLUGIN_VERSION);
        debug(`update check: comparison result ${comparison} (remote vs local)`);
        if (comparison > 0) {
            const message = `${PLUGIN_NAME} v${remoteVersion} is available (you have v${PLUGIN_VERSION}). To update, re-add or refresh the plugin in your client's plugin manager.`;
            log.info(`Update available: v${remoteVersion} (current v${PLUGIN_VERSION}).`);
            if (options?.notifyOnUpdate && !toastedThisStart) {
                toastedThisStart = true;
                notify(`KornolQuest Mobile v${remoteVersion} is available. Refresh the plugin in your plugin manager to update.`);
            }
            return { state: "update-available", localVersion: PLUGIN_VERSION, remoteVersion, message };
        }
        return {
            state: "up-to-date",
            localVersion: PLUGIN_VERSION,
            remoteVersion,
            message: `You're up to date (v${PLUGIN_VERSION}).`,
        };
    } catch (error) {
        log.warn("Update check threw", error);
        return fail("network error");
    }
}
