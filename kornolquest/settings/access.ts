/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { Settings, useSettings } from "@api/Settings";
import { UserStore } from "@webpack/common";

import type { QuestCombinationKey } from "./def";

export const KORNOLQUEST_PLUGIN_NAME = "KornolQuest";

interface KornolQuestSettingsOverrides {
    usedKonamiCode?: boolean;
    autoEnrollQuestsUnpaused?: boolean;
    autoCompleteQuestsUnpaused?: boolean;
    enrollmentRateLimitBlockedUntil?: Record<string, number>;
    autoCompleteQuestCombinations: QuestCombinationKey[];
    preventNotificationCombinations: QuestCombinationKey[];
    preventNotificationTerms: string;
    hiddenQuestCombinations: QuestCombinationKey[];
    hiddenQuestTerms: string;
    ignoredQuestIDs: Record<string, string[]>;
    resumeQuestIDs: Record<string, { timestamp: number, questIDs: string[]; automaticQuestIDs?: string[]; }>;
}

type KornolQuestSettings = Settings["plugins"][typeof KORNOLQUEST_PLUGIN_NAME] & KornolQuestSettingsOverrides;

export function getKornolQuestSettings(): KornolQuestSettings {
    return Settings.plugins[KORNOLQUEST_PLUGIN_NAME] as KornolQuestSettings;
}

export function useKornolQuestSettings<K extends keyof KornolQuestSettings & string>(keys: readonly K[]): Pick<KornolQuestSettings, K> {
    return useSettings(keys.map(key => `plugins.${KORNOLQUEST_PLUGIN_NAME}.${key}`) as any).plugins[KORNOLQUEST_PLUGIN_NAME] as unknown as Pick<KornolQuestSettings, K>;
}

export function getCurrentUserId(userId?: string): string | null {
    return userId ?? UserStore.getCurrentUser()?.id ?? null;
}
