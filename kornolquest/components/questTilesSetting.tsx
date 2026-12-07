/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// PORT: plain Vencord's discord-types has no Quest types; they live in types/quest (copied from Equicord's discord-types).
import type { Quest } from "../types/quest";
import { findComponentByCodeLazy } from "@webpack";
import { useMemo, useState, useStateFromStores } from "@webpack/common";

// PORT: QuestStore is not exported from "@webpack/common" on plain Vencord; utils/questStore looks it up on both clients.
import { QuestStore } from "../utils/questStore";
import type { JSX } from "react";

import { enabledOnStartup } from "..";
import { getKornolQuestSettings, useKornolQuestSettings } from "../settings/access";
import { defaultQuestTileClaimedColorSetting, defaultQuestTileExpiredColorSetting, defaultQuestTileIgnoredColorSetting, defaultQuestTileUnclaimedColorSetting, type QuestTileColorSetting, type QuestTileGradient } from "../settings/def";
import { rerenderQuests } from "../settings/rerender";
import { getQuestTileClasses, getQuestTileStyle } from "../utils/questTiles";
import { q } from "../utils/ui";
import { type ManaSelectOption, SettingsCard, SettingsColorPicker, SettingsDescription, SettingsHeader, SettingsRow, SettingsRowItem, SettingsSection, SettingsSelect, SettingsSwitch } from "./shared";

const QuestTile = findComponentByCodeLazy(".rowIndex,trackGuildAndChannelMetadata") as React.ComponentType<{
    className?: string;
    quest: Quest;
}>;

const gradientOptions = [
    { label: "Intense Restyle Gradient", value: "intense" },
    { label: "Default Restyle Gradient", value: "default" },
    { label: "Subtle Black Gradient", value: "black" },
    { label: "No Gradient", value: "hide" },
] as const satisfies readonly { label: string, value: QuestTileGradient; }[];

const gradientManaOptions: ManaSelectOption[] = gradientOptions.map(({ label, value }) => ({
    id: value,
    label,
    value,
}));

type QuestTileColorKey =
    | "questTileUnclaimedColor"
    | "questTileClaimedColor"
    | "questTileIgnoredColor"
    | "questTileExpiredColor";

interface QuestTileColorOption {
    key: QuestTileColorKey;
    label: string;
    defaultValue: QuestTileColorSetting;
}

const colorOptions = [
    {
        key: "questTileUnclaimedColor",
        label: "Unclaimed",
        defaultValue: defaultQuestTileUnclaimedColorSetting,
    },
    {
        key: "questTileClaimedColor",
        label: "Claimed",
        defaultValue: defaultQuestTileClaimedColorSetting,
    },
    {
        key: "questTileIgnoredColor",
        label: "Ignored",
        defaultValue: defaultQuestTileIgnoredColorSetting,
    },
    {
        key: "questTileExpiredColor",
        label: "Expired",
        defaultValue: defaultQuestTileExpiredColorSetting,
    },
] as const satisfies readonly QuestTileColorOption[];

const defaultPreviewColorKey: QuestTileColorKey = "questTileUnclaimedColor";

function getRandomQuest(): Quest | null {
    const quests = Array.from(QuestStore.quests.values());
    return quests.length > 0 ? quests[Math.floor(Math.random() * quests.length)] : null;
}

function cloneDummyQuest(quest: Quest, dummyColor: QuestTileColorSetting): Quest & { dummyColor: QuestTileColorSetting; } {
    return {
        ...structuredClone(quest),
        dummyColor,
    };
}

function DummyQuestTile({
    disabled,
    dummyQuest,
    dummyGradient,
}: {
    disabled?: boolean;
    dummyQuest: Quest & { dummyColor: QuestTileColorSetting; };
    dummyGradient: QuestTileGradient;
}): JSX.Element {
    const classes = getQuestTileClasses(q("dummy-quest"), dummyQuest, dummyGradient);
    const style = getQuestTileStyle(dummyQuest);

    return (
        <div
            className={q("dummy-quest-preview", disabled ? "dimmed-settings-item" : undefined)}
            style={style}
            inert={true}
        >
            <QuestTile
                className={classes}
                quest={dummyQuest}
            />
        </div>
    );
}

function DummyQuestPreview({
    disabled,
    dummyColor,
    dummyGradient,
}: {
    disabled?: boolean;
    dummyColor: QuestTileColorSetting;
    dummyGradient: QuestTileGradient;
}): JSX.Element | null {
    const sourceQuest = useStateFromStores([QuestStore], getRandomQuest);

    const dummyQuest = useMemo(
        () => sourceQuest ? cloneDummyQuest(sourceQuest, dummyColor) : null,
        [dummyColor, sourceQuest]
    );

    if (!dummyQuest) return null;

    return (
        <DummyQuestTile
            disabled={disabled}
            dummyQuest={dummyQuest}
            dummyGradient={dummyGradient}
        />
    );
}

export function QuestTilesSetting(): JSX.Element {
    const questTiles = useKornolQuestSettings([
        "disableQuestsEverything",
        "questTileUnclaimedColor",
        "questTileClaimedColor",
        "questTileIgnoredColor",
        "questTileExpiredColor",
        "questTileGradient",
        "questTilePreload",
    ]);

    const [previewColorKey, setPreviewColorKey] = useState<QuestTileColorKey>(defaultPreviewColorKey);

    const disabled = questTiles.disableQuestsEverything;
    const previewColor = questTiles[previewColorKey] as QuestTileColorSetting;

    function updateColor(key: QuestTileColorKey, nextColor: QuestTileColorSetting): void {
        setPreviewColorKey(key);
        getKornolQuestSettings()[key] = nextColor;
    }

    function updateColorValue(key: QuestTileColorKey, setting: QuestTileColorSetting, value: number | null): void {
        if (typeof value !== "number") return;

        updateColor(key, {
            enabled: setting.enabled,
            color: value,
        });
    }

    function updateColorEnabled(key: QuestTileColorKey, setting: QuestTileColorSetting, enabled: boolean): void {
        updateColor(key, {
            ...setting,
            enabled,
        });
    }

    function updateGradient(value: string | string[] | null): void {
        if (typeof value !== "string") return;

        getKornolQuestSettings().questTileGradient = value as QuestTileGradient;
    }

    // V3 UI: questTilePreload is a boolean, so it is a switch now instead of
    // a two-option select. Same key, same default, same rerender side effect.
    function updatePreload(preload: boolean): void {
        getKornolQuestSettings().questTilePreload = preload;
        rerenderQuests();
    }

    return (
        <SettingsCard>
            <SettingsHeader> Quest Tiles </SettingsHeader>
            <SettingsDescription> Colour-code quests on the Quests page by their status. </SettingsDescription>
            <SettingsSection title="Behaviour">
                <SettingsSelect
                    label="Gradient style"
                    options={gradientManaOptions}
                    value={questTiles.questTileGradient}
                    selectionMode="single"
                    disabled={disabled}
                    fullWidth={true}
                    maxOptionsVisible={gradientManaOptions.length}
                    onSelectionChange={updateGradient}
                    tooltip={{
                        position: "top",
                        text: "Intense and Default use the selected tile color in the asset gradient."
                            + "\n\nSubtle Black keeps a darker neutral gradient for contrast."
                            + "\n\nNo Gradient removes the asset gradient, which can make some Quest artwork harder to read."
                    }}
                />
                <SettingsSwitch
                    checked={questTiles.questTilePreload}
                    disabled={disabled}
                    label="Preload all quest assets"
                    description="Loads every quest image when the Quests page opens, reducing layout shifting while scrolling. Off loads assets while scrolling, like stock Discord."
                    onChange={updatePreload}
                />
            </SettingsSection>
            <SettingsSection title="Tile colours" hint="Toggle a status off to keep Discord's default colour for it. The preview below follows the colour you edit.">
                <SettingsRow className="quest-tile-color-row">
                    {colorOptions.map(({ key, label }) => {
                        const setting = questTiles[key] as QuestTileColorSetting;

                        return (
                            <SettingsRowItem key={key} className="quest-tile-color-row-item">
                                <SettingsSwitch
                                    checked={setting.enabled}
                                    disabled={disabled}
                                    label={label}
                                    onChange={checked => updateColorEnabled(key, setting, checked)}
                                />
                                <div
                                    onFocusCapture={() => setPreviewColorKey(key)}
                                    onPointerDownCapture={() => setPreviewColorKey(key)}
                                >
                                    <SettingsColorPicker
                                        className={["quest-tile-color-picker", setting.enabled ? "" : "disabled-color-picker"].filter(Boolean)}
                                        color={setting.color}
                                        disabled={disabled || !setting.enabled}
                                        onChange={value => updateColorValue(key, setting, value)}
                                        showEyeDropper={true}
                                    />
                                </div>
                            </SettingsRowItem>
                        );
                    })}
                </SettingsRow>
            </SettingsSection>
            {enabledOnStartup && <DummyQuestPreview
                disabled={disabled}
                dummyColor={previewColor}
                dummyGradient={questTiles.questTileGradient as QuestTileGradient}
            />}
        </SettingsCard>
    );
}
