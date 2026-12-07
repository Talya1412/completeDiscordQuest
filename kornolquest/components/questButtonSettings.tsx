/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import type { JSX } from "react";

import { enabledOnStartup } from "..";
import { getKornolQuestSettings, useKornolQuestSettings } from "../settings/access";
import { type QuestButtonAction, type QuestButtonDisplayMode, type QuestButtonIndicatorMode } from "../settings/def";
import { startAutoFetchingQuests } from "../settings/fetching";
import { canShowBadge, canShowButton, canShowPill } from "../utils/ui";
import { DummyQuestButton } from "./questButton";
import { type ManaSelectOption, SettingsCard, SettingsColorPicker, SettingsDescription, SettingsHeader, SettingsRow, SettingsRowItem, SettingsSection, SettingsSelect } from "./shared";

const questButtonDisplayOptions = [
    { label: "Always", value: "always" },
    { label: "Unclaimed", value: "unclaimed" },
    { label: "Never", value: "never" },
] as const satisfies readonly { label: string; value: QuestButtonDisplayMode; }[];

const questButtonIndicatorOptions = [
    { label: "Pill", value: "pill" },
    { label: "Badge", value: "badge" },
    { label: "Both", value: "both" },
    { label: "None", value: "none" },
] as const satisfies readonly { label: string; value: QuestButtonIndicatorMode; }[];

const questButtonClickOptions = [
    { label: "Open Quests", value: "open-quests" },
    { label: "Context Menu", value: "context-menu" },
    { label: "Plugin Settings", value: "plugin-settings" },
    { label: "Nothing", value: "nothing" },
] as const satisfies readonly { label: string; value: QuestButtonAction; }[];

function toManaOptions<T extends string | number>(options: readonly { label: string; value: T; }[]): ManaSelectOption[] {
    return options.map(({ label, value }) => ({
        id: String(value),
        label,
        value: String(value),
    }));
}

const questButtonDisplayManaOptions = toManaOptions(questButtonDisplayOptions);
const questButtonIndicatorManaOptions = toManaOptions(questButtonIndicatorOptions);
const questButtonClickManaOptions = toManaOptions(questButtonClickOptions);

export function QuestButtonSetting(): JSX.Element {
    const questButton = useKornolQuestSettings([
        "disableQuestsEverything",
        "questButtonDisplay",
        "questButtonIndicator",
        "questButtonBadgeCount",
        "questButtonBadgeColor",
        "questButtonLeftClickAction",
        "questButtonMiddleClickAction",
        "questButtonRightClickAction",
    ]);

    const disabled = questButton.disableQuestsEverything;

    function updateQuestButtonDisplay(value: string | string[] | null) {
        if (typeof value !== "string") return;

        getKornolQuestSettings().questButtonDisplay = value as QuestButtonDisplayMode;
        startAutoFetchingQuests(true);
    }

    function updateQuestButtonIndicator(value: string | string[] | null) {
        if (typeof value !== "string") return;

        getKornolQuestSettings().questButtonIndicator = value as QuestButtonIndicatorMode;
        startAutoFetchingQuests(true);
    }

    function updateQuestButtonAction(key: "questButtonLeftClickAction" | "questButtonMiddleClickAction" | "questButtonRightClickAction", value: string | string[] | null) {
        if (typeof value !== "string") return;

        getKornolQuestSettings()[key] = value as QuestButtonAction;
    }

    function updateBadgeColor(value: number | null) {
        getKornolQuestSettings().questButtonBadgeColor = value;
    }

    return (
        <SettingsCard>
            <SettingsRow>
                <SettingsRowItem>
                    <SettingsHeader> Quest Button </SettingsHeader>
                    <SettingsDescription> A Quest shortcut in the server list, with an optional indicator for unclaimed quests. </SettingsDescription>
                </SettingsRowItem>
                {enabledOnStartup && <SettingsRowItem width="content">
                    <DummyQuestButton
                        badgeColor={questButton.questButtonBadgeColor}
                        leftClickAction={questButton.questButtonLeftClickAction}
                        middleClickAction={questButton.questButtonMiddleClickAction}
                        rightClickAction={questButton.questButtonRightClickAction}
                        showBadge={canShowBadge(questButton.questButtonIndicator)}
                        showPill={canShowPill(questButton.questButtonIndicator)}
                        visible={canShowButton(questButton.questButtonDisplay)}
                    />
                </SettingsRowItem>}
            </SettingsRow>
            <SettingsSection title="Visibility and badge" hint="The preview above updates as you change these.">
                <SettingsRow>
                    <SettingsRowItem>
                        <SettingsSelect
                            label="Button visibility"
                            options={questButtonDisplayManaOptions}
                            value={questButton.questButtonDisplay}
                            selectionMode="single"
                            disabled={disabled}
                            fullWidth={true}
                            onSelectionChange={updateQuestButtonDisplay}
                            tooltip={{
                                position: "top",
                                text: "Always shows the Quest Button whenever this feature is enabled."
                                    + "\n\nUnclaimed only shows it while you have relevant unclaimed Quest rewards."
                                    + "\n\nNever hides the Quest Button."
                            }}
                        />
                    </SettingsRowItem>
                    <SettingsRowItem>
                        <SettingsSelect
                            label="Unclaimed indicator"
                            options={questButtonIndicatorManaOptions}
                            value={questButton.questButtonIndicator}
                            selectionMode="single"
                            disabled={disabled}
                            fullWidth={true}
                            onSelectionChange={updateQuestButtonIndicator}
                            tooltip={{
                                position: "top",
                                text: "Pill shows Discord's unread-style marker beside the Quest Button."
                                    + "\n\nBadge shows the number of relevant unclaimed Quest rewards."
                                    + "\n\nBoth shows the pill and badge together."
                                    + "\n\nNone hides unclaimed indicators."
                            }}
                        />
                    </SettingsRowItem>
                    <SettingsRowItem>
                        <SettingsColorPicker
                            label="Badge colour"
                            className="quest-button-color-picker"
                            color={questButton.questButtonBadgeColor}
                            disabled={disabled}
                            onChange={updateBadgeColor}
                            showEyeDropper={true}
                        />
                    </SettingsRowItem>
                </SettingsRow>
            </SettingsSection>
            <SettingsSection title="Click actions">
                <SettingsRow>
                    <SettingsRowItem>
                        <SettingsSelect
                            label="Left click"
                            options={questButtonClickManaOptions}
                            value={questButton.questButtonLeftClickAction}
                            selectionMode="single"
                            disabled={disabled}
                            fullWidth={true}
                            onSelectionChange={value => updateQuestButtonAction("questButtonLeftClickAction", value)}
                        />
                    </SettingsRowItem>
                    <SettingsRowItem>
                        <SettingsSelect
                            label="Middle click"
                            options={questButtonClickManaOptions}
                            value={questButton.questButtonMiddleClickAction}
                            selectionMode="single"
                            disabled={disabled}
                            fullWidth={true}
                            onSelectionChange={value => updateQuestButtonAction("questButtonMiddleClickAction", value)}
                        />
                    </SettingsRowItem>
                    <SettingsRowItem>
                        <SettingsSelect
                            label="Right click"
                            options={questButtonClickManaOptions}
                            value={questButton.questButtonRightClickAction}
                            selectionMode="single"
                            disabled={disabled}
                            fullWidth={true}
                            onSelectionChange={value => updateQuestButtonAction("questButtonRightClickAction", value)}
                        />
                    </SettingsRowItem>
                </SettingsRow>
            </SettingsSection>
        </SettingsCard>
    );
}
