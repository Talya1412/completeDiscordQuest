/*
 * Questify, a Discord client mod plugin
 * Copyright (c) 2026 Etorix and contributors
 * Mobile port by Talya
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// Persistent plugin settings. Vendetta-lineage clients give every plugin
// a persistent storage object via "@vendetta/plugin"; Bunny, Kettu and
// Revenge all keep this surface. Values are merged over defaults so a
// stored blob from an older version can never produce undefined settings.

import { storage } from "@vendetta/plugin";
import { log, setDebugEnabled } from "./api";
import { defaultSettings, QuestifySettings, SpeedMode } from "./types";

export function getSettings(): QuestifySettings {
    try {
        const stored: Partial<QuestifySettings> = (storage as any)?.questify ?? {};
        const merged = { ...defaultSettings, ...stored };
        // Keep the logger's debug gate (api.ts) in sync without api.ts
        // ever importing this file: the gate is a pushed flag, not a read.
        setDebugEnabled(merged.debugMode);
        return merged;
    } catch (error) {
        log.warn("Reading settings failed; using defaults.", error);
        return { ...defaultSettings };
    }
}

export function updateSettings(patch: Partial<QuestifySettings>): QuestifySettings {
    const next = { ...getSettings(), ...patch };
    try {
        (storage as any).questify = next;
    } catch (error) {
        log.error("Saving settings failed.", error);
    }
    setDebugEnabled(next.debugMode);
    return next;
}

/**
 * Video progress pacing per speed mode.
 *
 * The hard cap comes from Venus's mobile quest completer, which mirrors
 * Discord's own VideoQuestPlayer: the server credits at most the wall
 * clock time since enrollment plus about 10 seconds of leeway, and the
 * real player reports whenever its position passes the previous report
 * by 6 to 8 seconds, carrying the position itself. Reporting faster than
 * 1x therefore buys nothing on mobile (the desktop plugin's "complete
 * quicker" mode only worked because it too ultimately reported elapsed
 * time). The modes below only change the report step size; the engine
 * always caps the reported timestamp at elapsed + leeway.
 */
export function videoPacing(mode: SpeedMode): { stepSeconds: number; intervalMs: number } {
    switch (mode) {
        case "realtime":
            // Closest to the real player: 6-8 s steps, polled every 5 s.
            return { stepSeconds: 7, intervalMs: 5_000 };
        case "fast":
            // Bigger steps, same server side cap. Fewer, larger reports.
            return { stepSeconds: 30, intervalMs: 15_000 };
        case "balanced":
        default:
            return { stepSeconds: 15, intervalMs: 10_000 };
    }
}

/** Seconds of leeway the server allows video progress ahead of wall time since enrollment. */
export const VIDEO_LEEWAY_SECONDS = 10;
