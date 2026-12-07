/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { copyWithToast } from "@utils/discord";
import { React } from "@webpack/common";
import type { JSX } from "react";

import { getKornolQuestSettings, useKornolQuestSettings } from "../settings/access";
import { buildDebugInfo } from "../utils/diagnostics";
import { clearKornolQuestLogBuffer, getKornolQuestLogBuffer, QL } from "../utils/logging";
import { q } from "../utils/ui";
import { applyKornolQuestUpdate, checkForUpdates, getUpdateState, isNativeUpdaterAvailable, type UpdateState } from "../utils/updater";
import { KORNOLQUEST_RELEASES_URL, KORNOLQUEST_VERSION } from "../utils/version";
import { ManaButton, SettingsCard, SettingsHeader, SettingsHint, SettingsParagraph, SettingsSection, SettingsSwitch } from "./shared";

function formatCheckedAt(timestamp: number | null): string {
    return timestamp ? new Date(timestamp).toLocaleString() : "never";
}

export function PluginUpdatesSetting(): JSX.Element {
    const { autoUpdate } = useKornolQuestSettings(["autoUpdate"]);
    const [snapshot, setSnapshot] = React.useState<UpdateState>(() => ({ ...getUpdateState() }));
    const [busy, setBusy] = React.useState<"check" | "apply" | null>(null);

    const refresh = React.useCallback(() => {
        setSnapshot({ ...getUpdateState() });
    }, []);

    const onCheckNow = React.useCallback(async () => {
        setBusy("check");
        await checkForUpdates({ manual: true });
        refresh();
        setBusy(null);
    }, [refresh]);

    const onApplyUpdate = React.useCallback(async () => {
        setBusy("apply");
        await applyKornolQuestUpdate();
        refresh();
        setBusy(null);
    }, [refresh]);

    const updateAvailable = snapshot.status === "update-available" && snapshot.remoteVersion;
    const nativeUpdater = isNativeUpdaterAvailable();

    return (
        <SettingsCard>
            <SettingsHeader> Updates </SettingsHeader>
            <SettingsSection title="Version" hint={`You have KornolQuest ${KORNOLQUEST_VERSION}. Update checks read the update manifest from the KornolQuest GitHub repository.`}>
                <SettingsParagraph>
                    {snapshot.status === "never" && "No update check has run yet in this session."}
                    {snapshot.status === "up-to-date" && `Up to date. Last checked ${formatCheckedAt(snapshot.lastCheckedAt)}.`}
                    {snapshot.status === "update-available" && `KornolQuest ${snapshot.remoteVersion} is available. Last checked ${formatCheckedAt(snapshot.lastCheckedAt)}.`}
                    {snapshot.status === "error" && `The last update check failed${snapshot.message ? `: ${snapshot.message}` : ""}. Last checked ${formatCheckedAt(snapshot.lastCheckedAt)}.`}
                </SettingsParagraph>
                {snapshot.lastApplyMessage && (
                    <SettingsHint>{snapshot.lastApplyMessage}</SettingsHint>
                )}
                <div className={q("settings-button")}>
                    <ManaButton
                        text={busy === "check" ? "Checking..." : "Check for updates now"}
                        variant="primary"
                        size="sm"
                        disabled={busy !== null}
                        onClick={() => { void onCheckNow(); }}
                    />
                </div>
                {updateAvailable && nativeUpdater && (
                    <div className={q("settings-button")}>
                        <ManaButton
                            text={busy === "apply" ? "Updating..." : `Update to ${snapshot.remoteVersion} now`}
                            variant="primary"
                            size="sm"
                            disabled={busy !== null}
                            onClick={() => { void onApplyUpdate(); }}
                        />
                    </div>
                )}
                {updateAvailable && !nativeUpdater && (
                    <>
                        <SettingsHint>
                            Installing updates from inside the client needs a desktop source install. This client cannot self update, so update from the releases page instead.
                        </SettingsHint>
                        <div className={q("settings-button")}>
                            <ManaButton
                                text="Open releases page"
                                variant="secondary"
                                size="sm"
                                onClick={() => { window.open(KORNOLQUEST_RELEASES_URL, "_blank"); }}
                            />
                        </div>
                    </>
                )}
            </SettingsSection>
            <SettingsSection title="Automatic updates">
                <SettingsSwitch
                    checked={autoUpdate}
                    label="Check for updates automatically"
                    description="Checks for a new KornolQuest version when the plugin starts and every 6 hours after that, and notifies you when one is available."
                    onChange={checked => { getKornolQuestSettings().autoUpdate = checked; }}
                />
            </SettingsSection>
        </SettingsCard>
    );
}

export function PluginDeveloperSetting(): JSX.Element {
    const { debugMode } = useKornolQuestSettings(["debugMode"]);
    const [, setLogRevision] = React.useState(0);

    const onCopyDebugInfo = React.useCallback(() => {
        void copyWithToast(buildDebugInfo(), "Debug info copied to clipboard!");
    }, []);

    const onClearDebugLog = React.useCallback(() => {
        clearKornolQuestLogBuffer();
        QL.info("DEBUG_LOG_CLEARED");
        setLogRevision(revision => revision + 1);
    }, []);

    return (
        <SettingsCard>
            <SettingsHeader> Developer </SettingsHeader>
            <SettingsSection title="Debug mode" hint="Debug mode only changes logging. It never changes how Quests are fetched, enrolled or completed.">
                <SettingsSwitch
                    checked={debugMode}
                    label="Enable debug mode"
                    description="Prints verbose [KornolQuest] debug logs to the console: quest scan decisions and skip reasons, fetch and patch results, auto complete state changes and update check steps."
                    onChange={checked => { getKornolQuestSettings().debugMode = checked; }}
                />
            </SettingsSection>
            {debugMode && (
                <SettingsSection title="Diagnostics" hint={`The last ${getKornolQuestLogBuffer().length} log entries are kept in memory.`}>
                    <div className={q("settings-button")}>
                        <ManaButton
                            text="Copy debug info"
                            variant="primary"
                            size="sm"
                            onClick={onCopyDebugInfo}
                        />
                    </div>
                    <div className={q("settings-button")}>
                        <ManaButton
                            text="Clear debug log"
                            variant="secondary"
                            size="sm"
                            onClick={onClearDebugLog}
                        />
                    </div>
                </SettingsSection>
            )}
        </SettingsCard>
    );
}
