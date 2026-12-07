/*
 * Questify, a Discord client mod plugin
 * Copyright (c) 2026 Etorix and contributors
 * Mobile port by Talya
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// The Discord quest protocol, as used by the desktop Questify.
//
// IMPORTANT FINDING from the desktop source: desktop Questify almost never
// calls the REST endpoints directly. It resolves Discord's own internal
// QuestActions functions by code search (desktop utils/completion.ts):
//   reportVideoProgress = findByCodeLazy(".QUESTS_VIDEO_PROGRESS(")
//   sendHeartbeat       = findByCodeLazy(".QUESTS_HEARTBEAT(")
//   enrollInQuestNative = findByCodeLazy('type:"QUESTS_ENROLL_BEGIN",')
//   fetchAndDispatch    = findByCodeLazy("QUESTS_FETCH_CURRENT_QUESTS_BEGIN")
// and reads state from the Flux QuestStore. The only literal REST calls in
// the whole desktop tree are GET /quests/{questId} (utils/fetching.ts) and
// GET /oauth2/tokens (utils/completion.ts).
//
// Those internal action functions are thin wrappers over the REST API
// below. The mobile client has no equivalent stable action surface, so
// this port calls the REST endpoints directly through the client's own
// authenticated HTTP module (api.ts getRest). The endpoint shapes are
// corroborated by a published, working Kettu quest plugin
// (Hetart234/orb-quest-plugin), which uses exactly:
//   GET  /quests/user
//   POST /quests/{id}/enroll
//   POST /quests/{id}/video-progress   { timestamp }
//   POST /quests/{id}/heartbeat        { stream_key }
//   POST /quests/{id}/claim
// This port prefers the current canonical forms (/quests/@me for the quest
// list, /quests/{id}/claim-reward for claiming, matching the desktop
// client's QuestActions) and falls back to the older aliases on a 404.

import { debug, getQuestStore, getRest, log } from "./api";
import { Quest, QuestTask, QuestUserStatus } from "./types";

function asMapValues(input: any): any[] {
    if (!input) return [];
    if (Array.isArray(input)) return input;
    if (typeof input.values === "function") {
        try { return Array.from(input.values()); } catch { return []; }
    }
    if (typeof input === "object") return Object.values(input);
    return [];
}

function pick(obj: any, camel: string, snake: string): any {
    if (!obj) return undefined;
    return obj[camel] !== undefined ? obj[camel] : obj[snake];
}

export function normalizeQuest(raw: any): Quest | null {
    if (!raw || typeof raw.id !== "string") return null;

    const config = raw.config ?? {};
    const taskConfig = pick(config, "taskConfigV2", "task_config_v2") ?? pick(config, "taskConfig", "task_config") ?? {};
    const rawTasks: Record<string, any> = taskConfig.tasks ?? {};

    const tasks: Record<string, QuestTask | undefined> = {};
    for (const [key, value] of Object.entries(rawTasks)) {
        if (!value || typeof value !== "object") continue;
        const task: any = value;
        tasks[key] = {
            type: task.type ?? key,
            target: typeof task.target === "number" ? task.target : 0,
            applications: task.applications,
            externalIds: pick(task, "externalIds", "external_ids"),
        };
    }

    // Legacy video quest shape: target carried on the config itself.
    if (!tasks.WATCH_VIDEO && !tasks.WATCH_VIDEO_ON_MOBILE) {
        const minutes = pick(config, "streamDurationRequirementMinutes", "stream_duration_requirement_minutes");
        if (typeof minutes === "number" && minutes > 0) {
            tasks.WATCH_VIDEO = { type: "WATCH_VIDEO", target: minutes * 60 };
        }
    }

    const statusRaw = pick(raw, "userStatus", "user_status");
    let userStatus: QuestUserStatus | null = null;
    if (statusRaw) {
        userStatus = {
            enrolledAt: pick(statusRaw, "enrolledAt", "enrolled_at") ?? null,
            completedAt: pick(statusRaw, "completedAt", "completed_at") ?? null,
            claimedAt: pick(statusRaw, "claimedAt", "claimed_at") ?? null,
            progress: statusRaw.progress ?? {},
        };
    }

    const messages = config.messages ?? {};
    return {
        id: raw.id,
        name: pick(messages, "questName", "quest_name") ?? config.name ?? raw.id,
        expiresAt: pick(config, "expiresAt", "expires_at") ?? null,
        tasks,
        userStatus,
        raw,
    };
}

export function questProgress(quest: Quest, taskType: string): number {
    const entry: any = quest.userStatus?.progress?.[taskType];
    if (!entry) return 0;
    if (typeof entry.value === "number") return entry.value;
    if (typeof entry.progress === "number") return entry.progress;
    return 0;
}

export function isExpired(quest: Quest): boolean {
    if (!quest.expiresAt) return false;
    const when = Date.parse(quest.expiresAt);
    return Number.isFinite(when) && when <= Date.now();
}

/** Read quests from the Flux QuestStore if the client exposes a usable one. */
export function questsFromStore(): Quest[] | null {
    const store = getQuestStore();
    if (!store) return null;
    try {
        let rawList: any[] = [];
        if (typeof store.getQuests === "function") {
            rawList = asMapValues(store.getQuests());
        }
        if (!rawList.length && store.quests) {
            rawList = asMapValues(store.quests);
        }
        if (!rawList.length) return null;
        const quests = rawList.map(normalizeQuest).filter((q): q is Quest => q !== null);
        return quests.length ? quests : null;
    } catch (error) {
        log.warn("Reading QuestStore failed; falling back to REST.", error);
        return null;
    }
}

async function restGetQuests(url: string): Promise<Quest[] | null> {
    const rest = getRest();
    if (!rest) return null;
    try {
        const response = await rest.get({ url, retries: 2 });
        const body = response?.body;
        const list = body?.quests ?? (Array.isArray(body) ? body : null);
        if (!Array.isArray(list)) return null;
        const quests = list.map(normalizeQuest).filter((q): q is Quest => q !== null);
        debug(`fetchQuests: ${quests.length} quests from GET ${url}`);
        return quests;
    } catch (error) {
        log.warn(`GET ${url} failed`, error);
        return null;
    }
}

/**
 * Fetch the current quest list. Store first (it is what the quest home UI
 * renders, so it is freshest), then REST: GET /quests/@me is the current
 * canonical "my quests" endpoint; GET /quests/user is the older alias the
 * published Kettu plugin uses, kept as a fallback.
 */
export async function fetchQuests(): Promise<Quest[]> {
    const fromStore = questsFromStore();
    if (fromStore) {
        debug(`fetchQuests: ${fromStore.length} quests from the QuestStore`);
        return fromStore;
    }

    for (const url of ["/quests/@me", "/quests/user"]) {
        const quests = await restGetQuests(url);
        if (quests) return quests;
    }
    log.error("Could not fetch quests from the store or the API.");
    return [];
}

async function restPost(url: string, body?: any): Promise<{ ok: boolean; status: number; body: any }> {
    const rest = getRest();
    if (!rest) return { ok: false, status: 0, body: null };
    try {
        const response = await rest.post({ url, body, retries: 1 });
        const result = { ok: !!response?.ok, status: response?.status ?? 0, body: response?.body ?? null };
        debug(`POST ${url} -> HTTP ${result.status}, ok=${result.ok}`);
        return result;
    } catch (error) {
        log.warn(`POST ${url} threw`, error);
        return { ok: false, status: 0, body: null };
    }
}

/** QuestTargetedContent.QUEST_HOME_MOBILE: where the phone app says a quest was accepted from. */
export const QUEST_HOME_MOBILE = 12;

/**
 * Enroll in a quest. The body matches a manual tap on the phone as
 * closely as a plugin can reproduce it, following Venus's mobile quest
 * completer (questEnrollBody in Venus-Patches bootstrap.js): the
 * enrollment location is QUEST_HOME_MOBILE (12, confirmed in Endcord's
 * discord-types enums/quests.ts) and the two sealed ad metadata fields
 * are present but null. Venus fills them from Discord's internal
 * QuestDataUtils module (getAdDecisionData / getAdMetadataSealed /
 * getAdTrafficMetadataSealed); those internals are addressed by numeric
 * Hermes module id in Venus and have no stable Metro name a plugin can
 * rely on, so they are sent null, which is the same shape Discord itself
 * produces for quests with no ad decision attached.
 */
export async function enrollQuest(questId: string): Promise<boolean> {
    const result = await restPost(`/quests/${questId}/enroll`, {
        location: QUEST_HOME_MOBILE,
        metadata_sealed: null,
        traffic_metadata_sealed: null,
    });
    debug(`enroll ${questId}: HTTP ${result.status}, ok=${result.ok}`);
    if (!result.ok) log.warn(`Enroll failed for quest ${questId}`, result.status, result.body);
    return result.ok;
}

/**
 * Report video quest progress. `timestamp` is the position in seconds the
 * server should credit. Desktop Questify reports through Discord's
 * internal QUESTS_VIDEO_PROGRESS action in small jittered steps
 * (utils/completion.ts reportVideoQuestProgress); the REST equivalent is
 * POST /quests/{id}/video-progress with { timestamp }.
 */
export async function reportVideoProgress(questId: string, timestampSeconds: number): Promise<boolean> {
    const result = await restPost(`/quests/${questId}/video-progress`, { timestamp: Math.floor(timestampSeconds) });
    debug(`video progress ${questId}: reported ${Math.floor(timestampSeconds)}s, HTTP ${result.status}, ok=${result.ok}`);
    if (!result.ok) log.warn(`Video progress failed for quest ${questId}`, result.status, result.body);
    return result.ok;
}

/**
 * Resolve the executable path Discord's desktop reports for a game, the
 * way Venus's questPlay does it: GET /applications/public returns the
 * app's Windows executables, the completer picks a real game exe (never
 * a launcher, test, setup or helper binary) and reports its last two
 * path components. Returns null when unknown; desktop sends no path for
 * a game it cannot place either.
 */
const executablePathCache = new Map<string, string | null>();
export async function resolveExecutablePath(applicationId: string): Promise<string | null> {
    if (executablePathCache.has(applicationId)) return executablePathCache.get(applicationId) ?? null;
    const rest = getRest();
    if (!rest) return null;
    let path: string | null = null;
    try {
        const response = await rest.get({ url: `/applications/public?application_ids=${applicationId}`, retries: 1 });
        const list = response?.body;
        const app = Array.isArray(list) ? list.find((a: any) => a && String(a.id) === applicationId) : null;
        const executables: any[] = Array.isArray(app?.executables) ? app.executables : [];
        const badName = /(^|[\/_.-])(test|launcher|crash|helper|setup|update|install|unins)/i;
        const names = executables
            .filter((e: any) => e && e.os === "win32" && !e.is_launcher && typeof e.name === "string" && /\.exe$/i.test(e.name))
            .map((e: any) => String(e.name).replace(/^>/, "").replace(/\\/g, "/").toLowerCase())
            .filter((name: string) => !badName.test(name));
        names.sort();
        if (names.length) {
            const parts = names[0].split("/").filter(Boolean);
            path = parts.length >= 2 ? parts.slice(-2).join("/") : (app?.name ? `${String(app.name).toLowerCase()}/${parts[0]}` : null);
        }
        debug(`executable lookup for application ${applicationId}: ${path ?? "no suitable Windows executable found"}`);
        if (executablePathCache.size >= 64) executablePathCache.delete(executablePathCache.keys().next().value);
        executablePathCache.set(applicationId, path);
    } catch (error) {
        log.warn(`Executable lookup failed for application ${applicationId}`, error);
    }
    return path;
}

export interface HeartbeatReply {
    ok: boolean;
    status: number;
    /** Server credited progress for the task type, if the reply carried it. */
    progressValue: number | null;
    completed: boolean;
    /** Raw reply body (snake_case user status shape). */
    body: any;
}

/**
 * Send a play/activity heartbeat with the exact body Discord's own
 * sendHeartbeat uses, as reverse engineered and battle tested on mobile
 * by Venus's quest completer (questHeartbeat in Venus-Patches
 * bootstrap.js): { application_id, terminal: false }, plus
 * executable_path for game quests. There is NO stream_key for these
 * task types; the stream_key shape in the older Kettu orb plugin only
 * applies to stream quests, which every implementation skips.
 *
 * KNOWN LIMIT: Venus sends these beats disguised as the Windows desktop
 * client (rewritten X-Super-Properties and User-Agent, via a native
 * Morphe patch hook) because "Discord answers 401 when a phone reports
 * play time". A Vendetta-lineage plugin sends through the client's own
 * HTTP module with the phone's identity and cannot rewrite those
 * headers, so on current Discord these beats are expected to be refused
 * for most accounts. That is why heartbeat completion is experimental
 * and off by default in this port.
 */
export async function sendHeartbeat(questId: string, applicationId: string, executablePath: string | null, terminal: boolean, taskType: string): Promise<HeartbeatReply> {
    const body: Record<string, any> = { terminal };
    if (!terminal) {
        body.application_id = applicationId;
        if (executablePath) body.executable_path = executablePath;
    }
    const result = await restPost(`/quests/${questId}/heartbeat`, body);
    const replyBody = result.body ?? {};
    const progressEntry = replyBody?.progress?.[taskType];
    return {
        ok: result.ok,
        status: result.status,
        progressValue: typeof progressEntry?.value === "number" ? progressEntry.value : null,
        completed: !!replyBody?.completed_at,
        body: replyBody,
    };
}

/**
 * Claim a completed quest's reward. Both references deliberately never
 * claim in code: desktop Questify notifies and lets the user press the
 * quest CTA, and Venus's completer ends its settings with "You still
 * claim rewards yourself." This port implements claiming anyway (the
 * endpoint behind the client's claim action is
 * POST /quests/{id}/claim-reward, with the older /claim alias from the
 * published Kettu plugin tried on a 404) but ships it DISABLED by
 * default, following the references. See settings.ts.
 */
export async function claimQuest(questId: string): Promise<boolean> {
    const primary = await restPost(`/quests/${questId}/claim-reward`, {});
    debug(`claim ${questId} via claim-reward: HTTP ${primary.status}, ok=${primary.ok}`);
    if (primary.ok) return true;
    if (primary.status === 404) {
        const legacy = await restPost(`/quests/${questId}/claim`, {});
        debug(`claim ${questId} via legacy claim: HTTP ${legacy.status}, ok=${legacy.ok}`);
        if (legacy.ok) return true;
        log.warn(`Claim failed for quest ${questId}`, legacy.status, legacy.body);
        return false;
    }
    log.warn(`Claim failed for quest ${questId}`, primary.status, primary.body);
    return false;
}
