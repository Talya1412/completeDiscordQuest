/*
 * Questify, a Discord client mod plugin
 * Copyright (c) 2026 Etorix and contributors
 * Mobile port by Talya
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// Quest shapes, normalised from the two forms Discord uses:
// - the Flux QuestStore (camelCase: userStatus, taskConfigV2), and
// - the REST API (snake_case: user_status, task_config_v2).
// Field names mirror types/quest.ts of the desktop Questify port.

export const enum QuestTaskType {
    STREAM_ON_DESKTOP = "STREAM_ON_DESKTOP",
    PLAY_ON_DESKTOP = "PLAY_ON_DESKTOP",
    PLAY_ON_XBOX = "PLAY_ON_XBOX",
    PLAY_ON_PLAYSTATION = "PLAY_ON_PLAYSTATION",
    PLAY_ON_DESKTOP_V2 = "PLAY_ON_DESKTOP_V2",
    WATCH_VIDEO = "WATCH_VIDEO",
    WATCH_VIDEO_ON_MOBILE = "WATCH_VIDEO_ON_MOBILE",
    PLAY_ACTIVITY = "PLAY_ACTIVITY",
    ACHIEVEMENT_IN_GAME = "ACHIEVEMENT_IN_GAME",
    ACHIEVEMENT_IN_ACTIVITY = "ACHIEVEMENT_IN_ACTIVITY",
}

export interface QuestTask {
    type: string;
    /** Seconds of progress required (video seconds, play seconds, ...). */
    target: number;
    applications?: Array<{ id: string; name?: string }>;
    externalIds?: string[];
}

export interface QuestUserStatus {
    enrolledAt: string | null;
    completedAt: string | null;
    claimedAt: string | null;
    /** Progress per task type: { WATCH_VIDEO: { value: number } }. */
    progress: Record<string, { value?: number } | undefined>;
}

export interface Quest {
    id: string;
    name: string;
    expiresAt: string | null;
    /** Raw task map keyed by task type, as Discord delivers it. */
    tasks: Record<string, QuestTask | undefined>;
    userStatus: QuestUserStatus | null;
    /** The untouched object, for debugging and forward compatibility. */
    raw: any;
}

export type SpeedMode = "realtime" | "balanced" | "fast";

export interface QuestifySettings {
    autoEnroll: boolean;
    autoComplete: boolean;
    /**
     * Off by default, deliberately: neither desktop Questify nor the Venus
     * quest completer claims rewards in code, both leave claiming to a
     * manual tap in the Quests screen. Enable if you accept the extra
     * automation footprint.
     */
    autoClaim: boolean;
    speedMode: SpeedMode;
    /**
     * Experimental: heartbeat based progress for PLAY_ON_DESKTOP and
     * PLAY_ACTIVITY quests, using the exact heartbeat body Venus's mobile
     * quest completer reverse engineered (see quests.ts). Default off,
     * because Discord answers phone-identity heartbeat requests with 401
     * unless the client identity is spoofed at the native layer, which a
     * plugin cannot do. See MOBILE_REPORT.md.
     */
    experimentalHeartbeats: boolean;
    /** Engine scan interval, seconds. */
    pollIntervalSeconds: number;
    /**
     * Debug mode (added in 1.1.0): verbose debug logging from the engine
     * and the quest protocol layer, plus a diagnostics section on the
     * settings page (version, counts, recent log lines, copy button).
     * Off by default; the extra logging is the only effect.
     */
    debugMode: boolean;
}

export const defaultSettings: QuestifySettings = {
    autoEnroll: true,
    autoComplete: true,
    autoClaim: false,
    speedMode: "balanced",
    experimentalHeartbeats: false,
    pollIntervalSeconds: 60,
    debugMode: false,
};
