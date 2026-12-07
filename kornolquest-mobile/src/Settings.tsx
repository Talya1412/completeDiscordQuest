/*
 * Questify, a Discord client mod plugin
 * Copyright (c) 2026 Etorix and contributors
 * Mobile port by Talya
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// Settings screen, built from the client's own form components
// (@vendetta/ui/components Forms), the standard settings surface for
// Vendetta-lineage plugins. Every component is looked up defensively:
// if a client build renames a form control, the page degrades to text
// rows instead of crashing the settings UI.

import { React } from "@vendetta/metro/common";
import { useProxy } from "@vendetta/storage";
import { storage } from "@vendetta/plugin";
import { Forms } from "@vendetta/ui/components";
import { copyToClipboard, getLogBuffer, isClipboardAvailable, notify } from "./api";
import { getSettings, updateSettings } from "./settings";
import { getTrackedQuestCount, listQuestsForDisplay, runScanNow } from "./engine";
import { checkForUpdates, PLUGIN_NAME, PLUGIN_VERSION } from "./updates";
import { SpeedMode } from "./types";

// vendetta-types only declares a subset of the Forms surface; the real
// components exist across the lineage, so destructure through any and
// keep the runtime guards below.
const { FormSection, FormRow, FormSwitchRow, FormText, FormDivider } = (Forms ?? {}) as any;

function Section({ title, children }: any) {
    if (FormSection) return <FormSection title={title}>{children}</FormSection>;
    return <>{children}</>;
}

function SwitchRow({ label, subLabel, settingKey }: any) {
    const settings = getSettings();
    const value = !!settings[settingKey as keyof typeof settings];
    if (FormSwitchRow) {
        return (
            <FormSwitchRow
                label={label}
                subLabel={subLabel}
                value={value}
                onValueChange={(next: boolean) => updateSettings({ [settingKey]: next })}
            />
        );
    }
    if (FormRow) {
        return (
            <FormRow
                label={label}
                subLabel={`${subLabel ?? ""} Currently ${value ? "on" : "off"}.`}
                onPress={() => updateSettings({ [settingKey]: !value })}
            />
        );
    }
    return null;
}

const SPEED_MODES: Array<{ mode: SpeedMode; label: string; subLabel: string }> = [
    { mode: "realtime", label: "Realtime", subLabel: "Reports video progress exactly like the real player, in small steps." },
    { mode: "balanced", label: "Balanced", subLabel: "Slightly larger reports, fewer requests. Same server side speed cap." },
    { mode: "fast", label: "Fast", subLabel: "Largest report steps. Cannot outrun the server's elapsed time cap; fewer, chunkier reports only." },
];

export default function SettingsPage() {
    useProxy(storage);
    const settings = getSettings();
    const [quests, setQuests] = React.useState<Array<{ name: string; detail: string }> | null>(null);
    const [updateStatus, setUpdateStatus] = React.useState<string | null>(null);
    const [checkingUpdate, setCheckingUpdate] = React.useState(false);
    // Bumped by "Refresh diagnostics" so the log buffer snapshot re-reads.
    const [, setDiagTick] = React.useState(0);

    const loadQuests = () => {
        listQuestsForDisplay().then(setQuests).catch(() => setQuests([]));
    };

    const runUpdateCheck = () => {
        if (checkingUpdate) return;
        setCheckingUpdate(true);
        setUpdateStatus("Checking for updates...");
        checkForUpdates()
            .then(result => setUpdateStatus(result.message))
            .catch(() => setUpdateStatus("Couldn't check for updates. Check your connection and try again."))
            .finally(() => setCheckingUpdate(false));
    };

    const settingsSummary = [
        `auto enroll ${settings.autoEnroll ? "on" : "off"}`,
        `auto complete ${settings.autoComplete ? "on" : "off"}`,
        `auto claim ${settings.autoClaim ? "on" : "off"}`,
        `speed ${settings.speedMode}`,
        `heartbeats ${settings.experimentalHeartbeats ? "on" : "off"}`,
        `scan every ${settings.pollIntervalSeconds}s`,
    ].join(", ");

    const logLines = settings.debugMode ? getLogBuffer().slice(-50) : [];
    const diagnosticsText = [
        `${PLUGIN_NAME} v${PLUGIN_VERSION}`,
        `Tracked quests (last scan): ${getTrackedQuestCount()}`,
        `Settings: ${settingsSummary}`,
        "",
        ...logLines,
    ].join("\n");

    return (
        <>
            <Section title="Automation">
                <SwitchRow label="Auto enroll" subLabel="Accept new quests automatically, one at a time, soonest expiring first." settingKey="autoEnroll" />
                {FormDivider && <FormDivider />}
                <SwitchRow label="Auto complete" subLabel="Complete enrolled quests in the background. Video quests run at the pace of the real player." settingKey="autoComplete" />
                {FormDivider && <FormDivider />}
                <SwitchRow label="Auto claim rewards" subLabel="Off by default, like desktop Questify and Venus: claiming is the one step they leave to a manual tap." settingKey="autoClaim" />
            </Section>

            <Section title="Video speed">
                {SPEED_MODES.map(({ mode, label, subLabel }) => (
                    FormRow ? (
                        <FormRow
                            key={mode}
                            label={label}
                            subLabel={subLabel}
                            trailing={settings.speedMode === mode ? "Selected" : undefined}
                            onPress={() => updateSettings({ speedMode: mode })}
                        />
                    ) : null
                ))}
            </Section>

            <Section title="Experimental">
                <SwitchRow
                    label="Play and Activity heartbeats"
                    subLabel="Tries to complete Play and Activity quests with desktop style heartbeats. Discord usually refuses play time reported with a phone identity (HTTP 401), so this mostly does not work from a plugin. Off by default."
                    settingKey="experimentalHeartbeats"
                />
            </Section>

            <Section title="Developer">
                <SwitchRow
                    label="Debug mode"
                    subLabel="Verbose logging of engine decisions, quest skips, enroll and progress results, and update checks, plus a diagnostics section below. Logging only; quest behaviour does not change."
                    settingKey="debugMode"
                />
            </Section>

            <Section title="Updates">
                {FormRow && (
                    <FormRow
                        label="Check for updates"
                        subLabel={updateStatus ?? `You have v${PLUGIN_VERSION}. Tap to check GitHub for a newer build.`}
                        onPress={runUpdateCheck}
                    />
                )}
                {FormText && (
                    <FormText>
                        Updating itself is your client's job: if a newer version exists, re-add or refresh this plugin
                        in your client's plugin manager and it will fetch the new build.
                    </FormText>
                )}
            </Section>

            {settings.debugMode && (
                <Section title="Diagnostics">
                    {FormText && <FormText>{`Version: ${PLUGIN_VERSION} (${PLUGIN_NAME})`}</FormText>}
                    {FormText && <FormText>{`Tracked quests (last scan): ${getTrackedQuestCount()}`}</FormText>}
                    {FormText && <FormText>{`Settings: ${settingsSummary}`}</FormText>}
                    {FormRow && (
                        <FormRow label="Refresh diagnostics" subLabel="Re-read the log buffer and counters." onPress={() => setDiagTick(tick => tick + 1)} />
                    )}
                    {isClipboardAvailable() && FormRow && (
                        <FormRow
                            label="Copy diagnostics"
                            subLabel="Copies the version, counters and the log lines below to the clipboard."
                            onPress={() => notify(copyToClipboard(diagnosticsText) ? "Diagnostics copied to the clipboard." : "Copying to the clipboard failed.")}
                        />
                    )}
                    {FormText && <FormText>{logLines.length ? logLines.join("\n") : "No log lines yet. Run a scan to produce some."}</FormText>}
                </Section>
            )}

            <Section title="Quests">
                {FormRow && (
                    <FormRow label="Run a scan now" subLabel="Fetch quests and continue automation immediately." onPress={() => runScanNow()} />
                )}
                {FormRow && (
                    <FormRow label="Refresh quest list" subLabel="Load the current quests and their progress." onPress={loadQuests} />
                )}
                {quests === null && FormText && <FormText>Tap "Refresh quest list" to see your quests.</FormText>}
                {Array.isArray(quests) && quests.length === 0 && FormText && <FormText>No quests found.</FormText>}
                {Array.isArray(quests) && quests.map(quest => (
                    FormRow
                        ? <FormRow key={quest.name + quest.detail} label={quest.name} subLabel={quest.detail} />
                        : FormText ? <FormText key={quest.name}>{quest.name}: {quest.detail}</FormText> : null
                ))}
            </Section>

            <Section title="About">
                {FormText && (
                    <FormText>
                        KornolQuest Mobile v{PLUGIN_VERSION} by Talya (GPL-3.0-or-later).
                        Stream quests are never automated: they need a real Go Live session. Automating quests can violate
                        Discord's Terms of Service, and Discord can pause quest access on accounts that complete quests
                        automatically. Use at your own risk.
                    </FormText>
                )}
            </Section>
        </>
    );
}
