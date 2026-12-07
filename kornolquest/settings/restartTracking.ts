/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { SettingsStore } from "@api/Settings";
import type { DefinedSettings, SettingsDefinition } from "@utils/types";

import { Alerts } from "../utils/ui";

type RestartTrackingSettings = Pick<DefinedSettings<SettingsDefinition>, "def" | "pluginName">;

interface RestartPromptOptions {
    onDecline?: () => void;
    // Optional replacement for the default prompt body, used by flows
    // (like the self updater) that need to explain more than a plain
    // settings change, for example that a rebuild is required first.
    message?: string;
}

let restartDirty = false;
let didAttachRestartListeners = false;
const restartListenerCleanups: (() => void)[] = [];

function getRestartSettingPaths(settings: RestartTrackingSettings): string[] {
    return Object.entries(settings.def)
        // PORT: "restartNeeded" on setting definitions is an Equicord only
        // extension of PluginSettingDef; plain Vencord's types do not know it,
        // so it is read through a cast. The flag itself is still written by
        // settings/store.ts on both clients (the value is stored either way).
        .filter(([, definition]) => (definition as { restartNeeded?: boolean; }).restartNeeded)
        .map(([key]) => `plugins.${settings.pluginName}.${key}`);
}

export function initializeRestartTracking(settings: RestartTrackingSettings): void {
    if (didAttachRestartListeners) {
        return;
    }

    didAttachRestartListeners = true;

    for (const path of getRestartSettingPaths(settings)) {
        const markRestartDirty = () => { restartDirty = true; };

        SettingsStore.addChangeListener(path, markRestartDirty);
        restartListenerCleanups.push(() => SettingsStore.removeChangeListener(path, markRestartDirty));
    }
}

export function disposeRestartTracking(): void {
    for (const cleanup of restartListenerCleanups.splice(0)) {
        cleanup();
    }

    didAttachRestartListeners = false;
}

export function isRestartDirty(): boolean {
    return restartDirty;
}

export function setRestartDirty(dirty: boolean): void {
    restartDirty = dirty;
}

export function promptToRestartIfDirty({ onDecline, message }: RestartPromptOptions = {}): boolean {
    if (!restartDirty) {
        return false;
    }

    let didConfirm = false;
    let didDecline = false;

    function declineRestart(): void {
        if (didConfirm || didDecline) {
            return;
        }

        didDecline = true;

        if (onDecline) {
            setTimeout(onDecline, 0);
        }
    }

    Alerts.show({
        title: "Restart Required",
        body: message ?? "A change you've made to KornolQuest's settings requires a restart.",
        confirmText: "Restart",
        cancelText: "Later",
        onConfirm: () => {
            didConfirm = true;
            location.reload();
        },
        onCancel: declineRestart,
        onCloseCallback: declineRestart,
    });

    return true;
}
