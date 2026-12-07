/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { useCallback, useMemo, useStateFromStores } from "@webpack/common";
import type { JSX } from "react";

import { getKornolQuestSettings, useKornolQuestSettings } from "../settings/access";
import { resetDangerousSettings } from "../settings/dangerous";
import { autoCompleteQuestTaskTypes, isAutoCompleteCompatible, type QuestCombinationKey } from "../settings/def";
import { getIgnoredQuestIDs, validateIgnoredQuests } from "../settings/ignoredQuests";
import { flushPendingAutoCompleteStagger } from "../utils/completion";
import { QuestStore } from "../utils/questStore";
import { Alerts, q } from "../utils/ui";
import { useQuestCombinationSelectProps } from "./questCombinationSelect";
import { ManaButton, type ManaSelectFormattedOption, SettingsCard, SettingsComboSelect, SettingsDangerSection, SettingsDescription, SettingsHeader, SettingsHint, SettingsSection, SettingsSelect, SettingsStatusSummary, SettingsSwitch } from "./shared";

type QuestDisableSettingKey =
    | "disableAccountPanelPromo"
    | "disableAccountPanelQuestProgress"
    | "disableFriendsListPromo"
    | "disableMembersListPromo"
    | "disableOrbsAndQuestsBadges"
    | "disableSponsoredBanner";

type QuestModifySettingKey =
    | "autoEnrollQuests"
    | "autoCompleteQuests"
    | "staggerSequentialAutoCompletes"
    | "autoCompleteQuestsSimultaneously"
    | "resumeInterruptedQuests"
    | "completeVideoQuestsQuicker"
    | "preventVideoQuestsPausing"
    | "hideNonAutoCompletableQuests"
    | "makeMobileVideoQuestsDesktopCompatible";

interface QuestDisableOption {
    key: QuestDisableSettingKey;
    label: string;
    hint: string;
}

const disableFeatureOptions = [
    {
        key: "disableSponsoredBanner",
        label: "Sponsored Banner",
        hint: "Paid Quest banner at the top of the Quests page.",
    },
    {
        key: "disableFriendsListPromo",
        label: "Friends List Promo",
        hint: "Card in the Friends List Active Now section for games with an active Quest.",
    },
    {
        key: "disableMembersListPromo",
        label: "Members List Promo",
        hint: "Playing icon on members who are in a game with an active Quest.",
    },
    {
        key: "disableAccountPanelPromo",
        label: "Account Panel Promo",
        hint: "Paid Quest promotion above your account panel.",
    },
    {
        key: "disableAccountPanelQuestProgress",
        label: "Account Panel Progress",
        hint: "Active and completed Quest progress above your account panel.",
    },
    {
        key: "disableOrbsAndQuestsBadges",
        label: "Quest & Orbs Badges",
        hint: "Profile badges for completing a Quest or buying the Orbs badge.",
    },
] as const satisfies readonly QuestDisableOption[];

// V3 UI: each option carries its one-line hint as its select description,
// replacing the single six-part tooltip wall this control used to have.
const disableManaOptions: ManaSelectFormattedOption[] = disableFeatureOptions.map(({ key, label, hint }) => ({
    id: key,
    label,
    value: key,
    description: hint,
}));

export function QuestFeaturesSetting(): JSX.Element {
    const questFeatures = useKornolQuestSettings([
        "disableQuestsEverything",
        "disableSponsoredBanner",
        "disableFriendsListPromo",
        "disableMembersListPromo",
        "disableAccountPanelPromo",
        "disableAccountPanelQuestProgress",
        "disableOrbsAndQuestsBadges",
        "resumeInterruptedQuests",
        "allowChangingDangerousSettings",
        "makeMobileVideoQuestsDesktopCompatible",
        "usedKonamiCode",
        "autoEnrollQuests",
        "autoCompleteQuests",
        "staggerSequentialAutoCompletes",
        "autoCompleteQuestsSimultaneously",
        "autoCompleteQuestCombinations",
        "completeVideoQuestsQuicker",
        "preventVideoQuestsPausing",
        "hideNonAutoCompletableQuests",
        "ignoredQuestIDs",
    ]);

    // V3 UI: live counts for the status summary at the top of the card.
    const trackedQuestCount = useStateFromStores([QuestStore], () => QuestStore.quests.size);
    const ignoredQuestCount = getIgnoredQuestIDs().length;

    const compatibleAutoCompleteTaskTypes = useMemo(() => autoCompleteQuestTaskTypes.filter(isAutoCompleteCompatible), []);

    const selectedDisableValues = disableFeatureOptions
        .filter(({ key }) => questFeatures[key])
        .map(({ key }) => key);

    function updateDisableValue(value: string | string[] | null) {
        const selectedKeys = new Set(Array.isArray(value) ? value : value ? [value] : []);

        for (const { key } of disableFeatureOptions) {
            getKornolQuestSettings()[key] = selectedKeys.has(key);
        }
    }

    function confirmDangerousSettingChange(body: string, onConfirm: () => void) {
        Alerts.show({
            title: "Are you sure?",
            body,
            confirmText: "Continue",
            confirmVariant: "critical-primary",
            cancelText: "Cancel",
            onConfirm,
        });
    }

    const updateAutoCompleteQuestCombinations = useCallback((combinations: QuestCombinationKey[]) => {
        getKornolQuestSettings().autoCompleteQuestCombinations = combinations;
        validateIgnoredQuests();
    }, []);

    const autoCompleteComboProps = useQuestCombinationSelectProps({ value: questFeatures.autoCompleteQuestCombinations, onChange: updateAutoCompleteQuestCombinations, taskTypes: compatibleAutoCompleteTaskTypes });

    function updateDisableEverything(checked: boolean) {
        function setDisableEverything() {
            getKornolQuestSettings().disableQuestsEverything = checked;
        }

        if (checked) {
            confirmDangerousSettingChange(
                "This will completely disable Quest functionality.",
                () => {
                    resetDangerousSettings();
                    setDisableEverything();
                }
            );
        } else {
            setDisableEverything();
        }
    }

    function updateDangerousAccess(checked: boolean) {
        function setDangerousAccess() {
            getKornolQuestSettings().allowChangingDangerousSettings = checked;
        }

        if (checked) {
            confirmDangerousSettingChange(
                "This will allow changing dangerous settings.",
                setDangerousAccess
            );
        } else {
            resetDangerousSettings();
            setDangerousAccess();
        }
    }

    function updateModifyValue(key: QuestModifySettingKey, checked: boolean) {
        getKornolQuestSettings()[key] = checked;

        if (key === "hideNonAutoCompletableQuests" || key === "makeMobileVideoQuestsDesktopCompatible") {
            validateIgnoredQuests();
        } else if (key === "staggerSequentialAutoCompletes" && !checked) {
            flushPendingAutoCompleteStagger();
        }
    }

    const automationOn = questFeatures.autoCompleteQuests || questFeatures.autoEnrollQuests;
    const dangerousDisabled = questFeatures.disableQuestsEverything || !questFeatures.allowChangingDangerousSettings;
    const combinationCount = questFeatures.autoCompleteQuestCombinations.length;

    return (
        <SettingsCard>
            <SettingsHeader> Quest Features </SettingsHeader>
            <SettingsDescription> Turn off Quest clutter, or unlock automated Quest completion. </SettingsDescription>
            <SettingsStatusSummary items={[
                questFeatures.disableQuestsEverything
                    ? { label: "Quests disabled entirely", tone: "danger" }
                    : automationOn
                        ? { label: questFeatures.autoCompleteQuests ? "Auto-complete on" : "Auto-enrol only", tone: "positive" }
                        : { label: "Automation off", tone: "neutral" },
                { label: `${trackedQuestCount} quest${trackedQuestCount === 1 ? "" : "s"} tracked` },
                { label: `${ignoredQuestCount} ignored by you` },
                { label: `${combinationCount} auto-complete combination${combinationCount === 1 ? "" : "s"} selected` },
            ]} />
            <SettingsSection title="Disable features" hint="Hide the Quest promotions and panels you never use.">
                <SettingsSwitch
                    checked={questFeatures.disableQuestsEverything}
                    label="Completely disable Quest functionality"
                    description="Hides the Quests page and Quest elements across Discord and stops Quest data fetching. The shop is not affected."
                    onChange={updateDisableEverything}
                />
                <SettingsSelect
                    label="Disable specific features"
                    wrapTags={true}
                    options={disableManaOptions}
                    value={selectedDisableValues}
                    closeOnSelect={false}
                    maxOptionsVisible={7}
                    selectionMode="multiple"
                    disabled={questFeatures.disableQuestsEverything}
                    onSelectionChange={updateDisableValue}
                />
            </SettingsSection>
            <SettingsDangerSection title="Dangerous: Quest automation">
                <SettingsHint>
                    Discord punishes automated Quest completion, and detection cannot realistically be evaded. Punishments include losing access to Quests and their rewards, plus an account standing violation lasting 2 years per violation. Read Discord's <a href="https://discord.com/safety/platform-manipulation-policy-explainer" target="_blank" rel="noreferrer">platform manipulation policy</a>, then unlock these settings only if you accept the risk.
                </SettingsHint>
                <div className={q("settings-button", "allow-dangerous-button")}>
                    <ManaButton
                        text={questFeatures.allowChangingDangerousSettings
                            ? "Reset and lock dangerous settings"
                            : "Unlock dangerous settings"}
                        variant={questFeatures.allowChangingDangerousSettings ? "critical-secondary" : "critical-primary"}
                        fullWidth={true}
                        disabled={questFeatures.disableQuestsEverything}
                        onClick={() => updateDangerousAccess(!questFeatures.allowChangingDangerousSettings)}
                        size="sm"
                    />
                </div>
                <div style={{ display: questFeatures.allowChangingDangerousSettings ? undefined : "none" }}>
                    <SettingsSection title="Visibility">
                        <SettingsSwitch
                            disabled={dangerousDisabled}
                            checked={questFeatures.hideNonAutoCompletableQuests}
                            label="Hide quests that cannot be auto-completed"
                            description="Hides incomplete quests with no supported, enabled auto-complete combination. Claimed, expired, completed and in-progress quests are exempt."
                            onChange={checked => updateModifyValue("hideNonAutoCompletableQuests", checked)}
                        />
                    </SettingsSection>
                    <SettingsSection title="Video quests">
                        <SettingsSwitch
                            disabled={dangerousDisabled}
                            checked={questFeatures.completeVideoQuestsQuicker}
                            label="Finish video quests sooner"
                            description="Uses Discord's 24 second head start when auto-completing video quests. Manual completion still waits the full duration."
                            onChange={checked => updateModifyValue("completeVideoQuestsQuicker", checked)}
                        />
                        <SettingsSwitch
                            disabled={dangerousDisabled}
                            checked={questFeatures.preventVideoQuestsPausing}
                            label="Keep video quests playing when unfocused"
                            description="Stops Discord pausing the video when you switch away. Applies to manual completion only."
                            onChange={checked => updateModifyValue("preventVideoQuestsPausing", checked)}
                        />
                        <SettingsSwitch
                            disabled={dangerousDisabled}
                            checked={questFeatures.makeMobileVideoQuestsDesktopCompatible}
                            label="Complete mobile video quests on desktop"
                            description="Allows desktop completion for mobile video quests that can be enrolled in on desktop. Quests locked to mobile enrolment must be enrolled on mobile first."
                            onChange={checked => updateModifyValue("makeMobileVideoQuestsDesktopCompatible", checked)}
                        />
                    </SettingsSection>
                    <SettingsSection title="Auto-complete">
                        <SettingsSwitch
                            disabled={dangerousDisabled}
                            checked={questFeatures.staggerSequentialAutoCompletes}
                            label="Stagger sequential auto-completes"
                            description="Waits a random 5 seconds to 3 minutes between queued quests. No effect when simultaneous completion is on."
                            onChange={checked => updateModifyValue("staggerSequentialAutoCompletes", checked)}
                        />
                        <SettingsSwitch
                            disabled={dangerousDisabled}
                            checked={questFeatures.autoCompleteQuestsSimultaneously}
                            label="Complete quests simultaneously"
                            description="Runs every queued auto-complete at the same time instead of one after another."
                            onChange={checked => updateModifyValue("autoCompleteQuestsSimultaneously", checked)}
                        />
                        <SettingsSwitch
                            disabled={dangerousDisabled}
                            checked={questFeatures.resumeInterruptedQuests}
                            label="Resume after a reload or restart"
                            description="Resumes interrupted auto-completions, including quests that were queued but had not started."
                            onChange={checked => updateModifyValue("resumeInterruptedQuests", checked)}
                        />
                        {questFeatures.usedKonamiCode === true && (
                            <>
                                <SettingsSwitch
                                    disabled={dangerousDisabled}
                                    checked={questFeatures.autoCompleteQuests}
                                    label="Automatically complete compatible quests"
                                    description="Enrols in and completes eligible quests detected while Discord runs, for the combinations selected below. Waits out known rate-limit cooldowns and stops on repeated failures."
                                    onChange={checked => updateModifyValue("autoCompleteQuests", checked)}
                                />
                                <SettingsSwitch
                                    disabled={dangerousDisabled}
                                    checked={questFeatures.autoEnrollQuests}
                                    label="Automatically enrol in compatible quests"
                                    description="Enrols in eligible quests detected while Discord runs, without completing them."
                                    onChange={checked => updateModifyValue("autoEnrollQuests", checked)}
                                />
                            </>
                        )}
                        <SettingsComboSelect
                            label="Reward and task combinations to auto-complete"
                            maxOptionsVisible={7}
                            placeholder="Search reward and task combinations..."
                            disabled={dangerousDisabled}
                            {...autoCompleteComboProps}
                            tooltip={{
                                position: "top",
                                wider: true,
                                text: "Watch Video on Mobile Quests will only work on mobile Quests which are enrollable on desktop. If a Quest is locked to enrollment on mobile, you must first enroll in it on your mobile device before returning to desktop and refreshing your Quests."
                                    + "\n\nAll video related Quests usually send a stack trace with the progress reports. This means Discord would know exactly which functions were called, and can therefore verify that their own functions initiated the progress. KornolQuest erases this stack trace, but the absence of it will be just as telling as its presence."
                                    + "\n\nPlay on Desktop, Play on PlayStation, Play on Xbox, Play Activity, and Achievement in Activity Quests are only available on official desktop clients due to a limitation imposed by Discord. 3rd party clients such as web extensions, Vesktop, Equibop, and others, do not support auto-completing these Quest types."
                                    + "\n\nAll game related Quests usually send a game fingerprint with the heartbeat reports. This means Discord can use data from tens of thousands of users to determine whether other users are likely using a real game or are emulating the executable. There is no reasonable method to spoof this value, so KornolQuest leaves it blank, but the absence of it will be just as telling as poorly spoofing the value."
                                    + "\n\nSelected reward and task combinations apply to both manually queued and automatically started Quests. Auto-completion starts from Quest buttons on the Quests page or automatic processing. Quests are completed in the order they were queued, unless simultaneous completion is enabled above."
                                    + "\n\nAuto-completing Quests is the riskiest dangerous setting available. Enable it at your own risk."
                            }}
                        />
                    </SettingsSection>
                </div>
            </SettingsDangerSection>
        </SettingsCard>
    );
}
