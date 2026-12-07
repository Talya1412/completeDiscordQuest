/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { showNotification } from "@api/Notifications";
import type { PluginNative } from "@utils/types";

import { getKornolQuestSettings } from "../settings/access";
import { promptToRestartIfDirty, setRestartDirty } from "../settings/restartTracking";
import { QL } from "./logging";
import { compareVersions, isUpdateManifest, KORNOLQUEST_RELEASES_URL, KORNOLQUEST_VERSION, UPDATE_MANIFEST_URL, type UpdateManifest } from "./version";

// PORT: the native helper only exists in desktop (Electron) builds. On web
// clients this is undefined and the updater degrades to notification only:
// it can still check for new versions, but applying one needs the native
// file writer, so the settings UI offers the releases page instead.
const KornolQuestNative = VencordNative?.pluginHelpers?.KornolQuest as PluginNative<typeof import("../native")> | undefined;

export const UPDATE_CHECK_INTERVAL_MS = 6 * 60 * 60 * 1000; // 6 hours

export type UpdateCheckStatus = "never" | "up-to-date" | "update-available" | "error";

export interface UpdateState {
    status: UpdateCheckStatus;
    lastCheckedAt: number | null;
    remoteVersion: string | null;
    message: string | null;
    applying: boolean;
    lastApplyMessage: string | null;
}

const updateState: UpdateState = {
    status: "never",
    lastCheckedAt: null,
    remoteVersion: null,
    message: null,
    applying: false,
    lastApplyMessage: null,
};

let updateCheckTimer: ReturnType<typeof setInterval> | null = null;

export function getUpdateState(): Readonly<UpdateState> {
    return updateState;
}

export function isNativeUpdaterAvailable(): boolean {
    return typeof KornolQuestNative?.applyUpdate === "function";
}

async function fetchRemoteManifest(): Promise<UpdateManifest> {
    QL.debug("UPDATE_FETCH_MANIFEST", { url: UPDATE_MANIFEST_URL });

    const response = await fetch(UPDATE_MANIFEST_URL, {
        cache: "no-store",
        headers: { "cache-control": "no-cache" },
        signal: AbortSignal.timeout(30_000),
    });

    if (!response.ok) {
        throw new Error(`Update manifest request failed with HTTP ${response.status}.`);
    }

    const data: unknown = await response.json();

    if (!isUpdateManifest(data)) {
        throw new Error("The update manifest has an unexpected format.");
    }

    QL.debug("UPDATE_MANIFEST_FETCHED", { version: data.version, fileCount: data.files.length });

    return data;
}

// Runs one update check. Automatic checks (from the scheduler) respect the
// autoUpdate setting and notify the user when a newer version exists;
// manual checks (from the settings button) always run and report through
// the returned state instead of a notification.
export async function checkForUpdates({ manual = false }: { manual?: boolean; } = {}): Promise<Readonly<UpdateState>> {
    if (!manual && !getKornolQuestSettings().autoUpdate) {
        QL.debug("UPDATE_CHECK_SKIPPED", { reason: "auto_update_disabled" });
        return updateState;
    }

    QL.debug("UPDATE_CHECK_STARTED", { manual, localVersion: KORNOLQUEST_VERSION });

    try {
        const manifest = await fetchRemoteManifest();

        updateState.lastCheckedAt = Date.now();
        updateState.remoteVersion = manifest.version;

        if (compareVersions(manifest.version, KORNOLQUEST_VERSION) > 0) {
            updateState.status = "update-available";
            updateState.message = `KornolQuest ${manifest.version} is available. You have ${KORNOLQUEST_VERSION}.`;
            QL.info("UPDATE_AVAILABLE", { localVersion: KORNOLQUEST_VERSION, remoteVersion: manifest.version });

            if (!manual) {
                showNotification({
                    title: `KornolQuest ${manifest.version} is available`,
                    body: isNativeUpdaterAvailable()
                        ? `You have ${KORNOLQUEST_VERSION}. Open the KornolQuest settings to install the update.`
                        : `You have ${KORNOLQUEST_VERSION}. Click to open the releases page.`,
                    dismissOnClick: true,
                    onClick: isNativeUpdaterAvailable() ? undefined : () => { window.open(KORNOLQUEST_RELEASES_URL, "_blank"); },
                });
            }
        } else {
            updateState.status = "up-to-date";
            updateState.message = `KornolQuest is up to date (${KORNOLQUEST_VERSION}).`;
            QL.debug("UPDATE_UP_TO_DATE", { localVersion: KORNOLQUEST_VERSION, remoteVersion: manifest.version });
        }
    } catch (error) {
        updateState.lastCheckedAt = Date.now();
        updateState.status = "error";
        updateState.message = error instanceof Error ? error.message : "Update check failed.";
        QL.warn("UPDATE_CHECK_FAILED", { error });
    }

    return updateState;
}

export function startUpdateChecker(): void {
    if (updateCheckTimer !== null) {
        return;
    }

    QL.debug("UPDATE_CHECKER_STARTED", { intervalMs: UPDATE_CHECK_INTERVAL_MS });

    if (getKornolQuestSettings().autoUpdate) {
        void checkForUpdates();
    }

    updateCheckTimer = setInterval(() => { void checkForUpdates(); }, UPDATE_CHECK_INTERVAL_MS);
}

export function stopUpdateChecker(): void {
    if (updateCheckTimer !== null) {
        clearInterval(updateCheckTimer);
        updateCheckTimer = null;
        QL.debug("UPDATE_CHECKER_STOPPED");
    }
}

// Applies the pending update through the native helper. The helper
// downloads and hash-verifies every file before writing anything, so a
// failure here never leaves a half updated plugin folder. On success the
// user is prompted to restart through the existing restart tracking
// machinery, with an explanation that userplugins are compiled into the
// client, so a rebuild and reinject (or a restart on hot-build setups) is
// what actually loads the new code.
export async function applyKornolQuestUpdate(): Promise<{ success: boolean; message: string; }> {
    if (!isNativeUpdaterAvailable()) {
        const message = "Self update is only available on desktop source installs. Open the releases page to update manually.";
        updateState.lastApplyMessage = message;
        QL.debug("UPDATE_APPLY_UNAVAILABLE", { reason: "native_helper_missing" });
        return { success: false, message };
    }

    if (updateState.applying) {
        return { success: false, message: "An update is already in progress." };
    }

    updateState.applying = true;
    QL.debug("UPDATE_APPLY_STARTED", { localVersion: KORNOLQUEST_VERSION, remoteVersion: updateState.remoteVersion });

    try {
        const result = await KornolQuestNative!.applyUpdate();

        if (!result.success) {
            const message = result.error ?? "The update failed.";
            updateState.lastApplyMessage = message;
            QL.warn("UPDATE_APPLY_FAILED", { error: message });
            return { success: false, message };
        }

        const message = `KornolQuest ${result.version ?? ""} was downloaded and installed into ${result.pluginDir ?? "the plugin folder"}.`;
        updateState.lastApplyMessage = message;
        updateState.status = "up-to-date";
        QL.info("UPDATE_APPLIED", { version: result.version, filesWritten: result.filesWritten, pluginDir: result.pluginDir });

        setRestartDirty(true);
        promptToRestartIfDirty({
            message: "KornolQuest was updated, but userplugins are compiled into the client, so the new code is not running yet. Rebuild and reinject your client (pnpm build && pnpm inject), then restart Discord. On setups that rebuild on launch, a plain restart is enough.",
        });

        return { success: true, message };
    } catch (error) {
        const message = error instanceof Error ? error.message : "The update failed unexpectedly.";
        updateState.lastApplyMessage = message;
        QL.error("UPDATE_APPLY_ERROR", { error });
        return { success: false, message };
    } finally {
        updateState.applying = false;
    }
}
