/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import type { JSX } from "react";

import { getKornolQuestSettings, useKornolQuestSettings } from "../settings/access";
import { defaultQuestOrder, type QuestOrderStatus, type QuestSubsort } from "../settings/def";
import { validateIgnoredQuests } from "../settings/ignoredQuests";
import { rerenderQuests } from "../settings/rerender";
import { type ManaSelectOption, SettingsCard, SettingsDescription, SettingsHeader, SettingsRow, SettingsRowItem, SettingsSection, SettingsSelect, SettingsSwitch } from "./shared";

const questStatusOptions = [
    { label: "Unclaimed", value: "UNCLAIMED" },
    { label: "Claimed", value: "CLAIMED" },
    { label: "Ignored", value: "IGNORED" },
    { label: "Expired", value: "EXPIRED" },
] as const satisfies readonly { label: string, value: QuestOrderStatus; }[];

const questPositionManaOptions: ManaSelectOption[] = ["First", "Second", "Third", "Fourth"].map((label, index) => ({
    id: String(index),
    label,
    value: String(index),
}));

questPositionManaOptions.push({ id: "hidden", label: "Hidden", value: "hidden" });

const baseSubsortOptions = [
    { label: "Added (Newest)", value: "Recent DESC" },
    { label: "Added (Oldest)", value: "Recent ASC" },
] as const satisfies readonly { label: string, value: QuestSubsort; }[];

const expiringSubsortOptions = [
    ...baseSubsortOptions,
    { label: "Expiring (Soonest)", value: "Expiring ASC" },
    { label: "Expiring (Latest)", value: "Expiring DESC" },
] as const satisfies readonly { label: string, value: QuestSubsort; }[];

const expiredSubsortOptions = [
    ...baseSubsortOptions,
    { label: "Expired (Most Recent)", value: "Expiring DESC" },
    { label: "Expired (Least Recent)", value: "Expiring ASC" },
] as const satisfies readonly { label: string, value: QuestSubsort; }[];

const claimedSubsortOptions = [
    ...baseSubsortOptions,
    { label: "Claimed (Most Recent)", value: "Claimed DESC" },
    { label: "Claimed (Least Recent)", value: "Claimed ASC" },
] as const satisfies readonly { label: string, value: QuestSubsort; }[];

function toManaOptions(options: readonly { label: string, value: QuestSubsort; }[]): ManaSelectOption[] {
    return options.map(({ label, value }) => ({
        id: value,
        label,
        value,
    }));
}

const unclaimedSubsortManaOptions = toManaOptions(expiringSubsortOptions);
const claimedSubsortManaOptions = toManaOptions(claimedSubsortOptions);
const ignoredSubsortManaOptions = toManaOptions(expiringSubsortOptions);
const expiredSubsortManaOptions = toManaOptions(expiredSubsortOptions);
const subsortTooltips = {
    unclaimedSubsort: "Completed but unclaimed Quests stay below incomplete unclaimed Quests, then this subsort is applied within those groups.",
    claimedSubsort: "Claimed Quests can be sorted by claim time or by when the Quest was added.",
    ignoredSubsort: "Ignored Quests still keep their ignored group position, then this subsort controls their order inside that group.",
    expiredSubsort: "Expired Quests can be sorted by expiration time or by when the Quest was added.",
} as const;

function sanitizeQuestOrder(order: unknown): QuestOrderStatus[] {
    const validStatuses = new Set<QuestOrderStatus>(defaultQuestOrder);
    const sanitized = Array.isArray(order)
        ? order.filter((status): status is QuestOrderStatus => validStatuses.has(status as QuestOrderStatus))
        : [];
    const uniqueOrder = Array.from(new Set(sanitized));

    for (const status of defaultQuestOrder) {
        if (!uniqueOrder.includes(status)) {
            uniqueOrder.push(status);
        }
    }

    return uniqueOrder;
}

export function ReorderQuestsSetting(): JSX.Element {
    const reorderQuests = useKornolQuestSettings([
        "disableQuestsEverything",
        "questOrder",
        "hiddenQuestStatuses",
        "unclaimedSubsort",
        "claimedSubsort",
        "ignoredSubsort",
        "expiredSubsort",
        "rememberQuestPageSort",
        "rememberQuestPageFilters",
    ]);

    const disabled = reorderQuests.disableQuestsEverything;
    const questOrder = sanitizeQuestOrder(reorderQuests.questOrder);

    function updateQuestOrder(status: QuestOrderStatus, value: string | string[] | null): void {
        if (typeof value !== "string") return;

        const hiddenStatuses = new Set(reorderQuests.hiddenQuestStatuses);

        if (value === "hidden") {
            hiddenStatuses.add(status);
            getKornolQuestSettings().hiddenQuestStatuses = Array.from(hiddenStatuses);
            validateIgnoredQuests();
            return;
        }

        const index = Number(value);

        if (!Number.isInteger(index) || index < 0 || index >= questOrder.length) return;

        const nextOrder = [...questOrder];
        const previousIndex = nextOrder.indexOf(status);

        nextOrder[previousIndex] = nextOrder[index];
        nextOrder[index] = status;
        hiddenStatuses.delete(status);
        getKornolQuestSettings().questOrder = nextOrder;
        getKornolQuestSettings().hiddenQuestStatuses = Array.from(hiddenStatuses);
        validateIgnoredQuests();
    }

    function updateSubsort(key: "unclaimedSubsort" | "claimedSubsort" | "ignoredSubsort" | "expiredSubsort", value: string | string[] | null): void {
        if (typeof value !== "string") return;

        getKornolQuestSettings()[key] = value;
        rerenderQuests();
    }

    function updateRememberSetting(key: "rememberQuestPageSort" | "rememberQuestPageFilters", checked: boolean): void {
        getKornolQuestSettings()[key] = checked;
    }

    return (
        <SettingsCard>
            <SettingsHeader> Reorder Quests </SettingsHeader>
            <SettingsDescription> Control how quests are grouped and sorted when the KornolQuest sort is selected on the Quests page. </SettingsDescription>
            <SettingsSection title="Status order" hint="Pick a position for each status, or hide it entirely. Choosing an occupied position swaps the two statuses. Hidden statuses are filtered out under every sort option.">
                <SettingsRow>
                    {questStatusOptions.map(({ label, value: status }) => (
                        <SettingsRowItem key={status}>
                            <SettingsSelect
                                label={label}
                                options={questPositionManaOptions}
                                value={reorderQuests.hiddenQuestStatuses.includes(status) ? "hidden" : String(questOrder.indexOf(status))}
                                selectionMode="single"
                                disabled={disabled}
                                fullWidth={true}
                                maxOptionsVisible={questPositionManaOptions.length}
                                onSelectionChange={value => updateQuestOrder(status, value)}
                            />
                        </SettingsRowItem>
                    ))}
                </SettingsRow>
            </SettingsSection>
            <SettingsSection title="Order within each status">
                <SettingsRow>
                    <SettingsRowItem>
                        <SettingsSelect
                            label="Unclaimed"
                            options={unclaimedSubsortManaOptions}
                            value={reorderQuests.unclaimedSubsort}
                            selectionMode="single"
                            disabled={disabled}
                            fullWidth={true}
                            maxOptionsVisible={unclaimedSubsortManaOptions.length}
                            onSelectionChange={value => updateSubsort("unclaimedSubsort", value)}
                            tooltip={{
                                position: "top",
                                text: subsortTooltips.unclaimedSubsort
                            }}
                        />
                    </SettingsRowItem>
                    <SettingsRowItem>
                        <SettingsSelect
                            label="Claimed"
                            options={claimedSubsortManaOptions}
                            value={reorderQuests.claimedSubsort}
                            selectionMode="single"
                            disabled={disabled}
                            fullWidth={true}
                            maxOptionsVisible={claimedSubsortManaOptions.length}
                            onSelectionChange={value => updateSubsort("claimedSubsort", value)}
                            tooltip={{
                                position: "top",
                                text: subsortTooltips.claimedSubsort
                            }}
                        />
                    </SettingsRowItem>
                </SettingsRow>
                <SettingsRow>
                    <SettingsRowItem>
                        <SettingsSelect
                            label="Ignored"
                            options={ignoredSubsortManaOptions}
                            value={reorderQuests.ignoredSubsort}
                            selectionMode="single"
                            disabled={disabled}
                            fullWidth={true}
                            maxOptionsVisible={ignoredSubsortManaOptions.length}
                            onSelectionChange={value => updateSubsort("ignoredSubsort", value)}
                            tooltip={{
                                position: "top",
                                text: subsortTooltips.ignoredSubsort
                            }}
                        />
                    </SettingsRowItem>
                    <SettingsRowItem>
                        <SettingsSelect
                            label="Expired"
                            options={expiredSubsortManaOptions}
                            value={reorderQuests.expiredSubsort}
                            selectionMode="single"
                            disabled={disabled}
                            fullWidth={true}
                            maxOptionsVisible={expiredSubsortManaOptions.length}
                            onSelectionChange={value => updateSubsort("expiredSubsort", value)}
                            tooltip={{
                                position: "top",
                                text: subsortTooltips.expiredSubsort
                            }}
                        />
                    </SettingsRowItem>
                </SettingsRow>
            </SettingsSection>
            <SettingsSection title="Quest page memory">
                <SettingsSwitch
                    checked={reorderQuests.rememberQuestPageSort}
                    disabled={disabled}
                    label="Remember the selected sort"
                    description="Off makes the Quests page open with the KornolQuest sort every time."
                    onChange={checked => updateRememberSetting("rememberQuestPageSort", checked)}
                />
                <SettingsSwitch
                    checked={reorderQuests.rememberQuestPageFilters}
                    disabled={disabled}
                    label="Remember the selected filters"
                    description="Off makes the Quests page open without task or reward filters every time."
                    onChange={checked => updateRememberSetting("rememberQuestPageFilters", checked)}
                />
            </SettingsSection>
        </SettingsCard>
    );
}
