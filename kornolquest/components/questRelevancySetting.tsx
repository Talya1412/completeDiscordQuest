/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { useCallback, useEffect, useRef, useState } from "@webpack/common";
import type { JSX } from "react";

import { getKornolQuestSettings, useKornolQuestSettings } from "../settings/access";
import { allQuestTaskTypes, type QuestCombinationKey } from "../settings/def";
import { validateIgnoredQuests } from "../settings/ignoredQuests";
import { useQuestCombinationSelectProps } from "./questCombinationSelect";
import { SettingsCard, SettingsComboSelect, SettingsDescription, SettingsHeader, SettingsSection, SettingsTextInput } from "./shared";

const TERMS_DEBOUNCE_MS = 400;
const TERMS_TOOLTIP_TEXT = "Separate terms with commas. Matching is case-insensitive."
    + "\n\nOptional strict prefixes narrow a term to one field:"
    + "\nname: or quest: matches Quest name."
    + "\ngame: or title: matches game title."
    + "\npub: or publisher: matches game publisher."
    + "\n\nTerms without a matching prefix check all three fields.";

export function QuestRelevancySetting(): JSX.Element {
    const questRelevancy = useKornolQuestSettings([
        "disableQuestsEverything",
        "preventNotificationCombinations",
        "preventNotificationTerms",
        "hiddenQuestCombinations",
        "hiddenQuestTerms",
    ]);

    const disabled = questRelevancy.disableQuestsEverything;
    const [preventTermsInput, setPreventTermsInput] = useState(questRelevancy.preventNotificationTerms);
    const [hiddenTermsInput, setHiddenTermsInput] = useState(questRelevancy.hiddenQuestTerms);
    const latestPreventTerms = useRef(preventTermsInput);
    const latestHiddenTerms = useRef(hiddenTermsInput);
    const lastCommittedPreventTerms = useRef(questRelevancy.preventNotificationTerms);
    const lastCommittedHiddenTerms = useRef(questRelevancy.hiddenQuestTerms);

    latestPreventTerms.current = preventTermsInput;
    latestHiddenTerms.current = hiddenTermsInput;

    useEffect(() => {
        if (questRelevancy.preventNotificationTerms !== lastCommittedPreventTerms.current) {
            lastCommittedPreventTerms.current = questRelevancy.preventNotificationTerms;
            setPreventTermsInput(questRelevancy.preventNotificationTerms);
        }
    }, [questRelevancy.preventNotificationTerms]);

    useEffect(() => {
        if (questRelevancy.hiddenQuestTerms !== lastCommittedHiddenTerms.current) {
            lastCommittedHiddenTerms.current = questRelevancy.hiddenQuestTerms;
            setHiddenTermsInput(questRelevancy.hiddenQuestTerms);
        }
    }, [questRelevancy.hiddenQuestTerms]);

    const commitPreventNotificationTerms = useCallback((value: string) => {
        lastCommittedPreventTerms.current = value;

        if (getKornolQuestSettings().preventNotificationTerms === value) {
            return;
        }

        getKornolQuestSettings().preventNotificationTerms = value;
        validateIgnoredQuests();
    }, []);

    const commitHiddenQuestTerms = useCallback((value: string) => {
        lastCommittedHiddenTerms.current = value;

        if (getKornolQuestSettings().hiddenQuestTerms === value) {
            return;
        }

        getKornolQuestSettings().hiddenQuestTerms = value;
        validateIgnoredQuests();
    }, []);

    useEffect(() => {
        if (preventTermsInput === questRelevancy.preventNotificationTerms) {
            return;
        }

        const timeout = setTimeout(() => commitPreventNotificationTerms(preventTermsInput), TERMS_DEBOUNCE_MS);

        return () => clearTimeout(timeout);
    }, [preventTermsInput, questRelevancy.preventNotificationTerms, commitPreventNotificationTerms]);

    useEffect(() => () => {
        commitPreventNotificationTerms(latestPreventTerms.current);
        commitHiddenQuestTerms(latestHiddenTerms.current);
    }, [commitPreventNotificationTerms, commitHiddenQuestTerms]);

    const updatePreventNotificationCombinations = useCallback((combinations: QuestCombinationKey[]) => {
        getKornolQuestSettings().preventNotificationCombinations = combinations;
        validateIgnoredQuests();
    }, []);

    const updateHiddenQuestCombinations = useCallback((combinations: QuestCombinationKey[]) => {
        getKornolQuestSettings().hiddenQuestCombinations = combinations;
        validateIgnoredQuests();
    }, []);

    const preventNotificationComboProps = useQuestCombinationSelectProps({ value: questRelevancy.preventNotificationCombinations, onChange: updatePreventNotificationCombinations, taskTypes: allQuestTaskTypes });
    const hiddenQuestComboProps = useQuestCombinationSelectProps({ value: questRelevancy.hiddenQuestCombinations, onChange: updateHiddenQuestCombinations, taskTypes: allQuestTaskTypes });

    return (
        <SettingsCard>
            <SettingsHeader> Quest Relevancy </SettingsHeader>
            <SettingsDescription> Decide which quests KornolQuest pays attention to. Queued, auto-completing, completed and in-progress quests are exempt from these filters. </SettingsDescription>
            <SettingsSection title="Mute notifications" hint="Matching quests are ignored by the Quest Button, its badge count and new quest alerts. They stay visible on the Quests page.">
                <SettingsComboSelect
                    label="Muted reward and task combinations"
                    disabled={disabled}
                    maxOptionsVisible={7}
                    placeholder="Search reward and task combinations..."
                    {...preventNotificationComboProps}
                />
                <SettingsTextInput
                    className="margin-top-9"
                    label="Muted name terms"
                    value={preventTermsInput}
                    disabled={disabled}
                    placeholder="Separate terms with commas. Matching is case-insensitive."
                    onChange={setPreventTermsInput}
                    onBlur={() => commitPreventNotificationTerms(preventTermsInput)}
                    onKeyDown={event => {
                        if (event.key === "Enter" && !event.nativeEvent.isComposing) {
                            commitPreventNotificationTerms(preventTermsInput);
                        }
                    }}
                    tooltip={{
                        position: "top",
                        wider: true,
                        text: TERMS_TOOLTIP_TEXT
                    }}
                />
            </SettingsSection>
            <SettingsSection title="Hide quests" hint="Matching quests are hidden from the Quests page and ignored by every KornolQuest feature, including alerts and auto-completion.">
                <SettingsComboSelect
                    label="Hidden reward and task combinations"
                    disabled={disabled}
                    maxOptionsVisible={7}
                    placeholder="Search reward and task combinations..."
                    {...hiddenQuestComboProps}
                />
                <SettingsTextInput
                    className="margin-top-9"
                    label="Hidden name terms"
                    value={hiddenTermsInput}
                    disabled={disabled}
                    placeholder="Separate terms with commas. Matching is case-insensitive."
                    onChange={setHiddenTermsInput}
                    onBlur={() => commitHiddenQuestTerms(hiddenTermsInput)}
                    onKeyDown={event => {
                        if (event.key === "Enter" && !event.nativeEvent.isComposing) {
                            commitHiddenQuestTerms(hiddenTermsInput);
                        }
                    }}
                    tooltip={{
                        position: "top",
                        wider: true,
                        text: TERMS_TOOLTIP_TEXT
                    }}
                />
            </SettingsSection>
        </SettingsCard>
    );
}
