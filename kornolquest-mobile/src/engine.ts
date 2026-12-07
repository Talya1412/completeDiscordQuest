/*
 * Questify, a Discord client mod plugin
 * Copyright (c) 2026 Etorix and contributors
 * Mobile port by Talya
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// The automation engine. Its shape follows Venus's mobile quest
// completer (Venus-Patches bootstrap.js, questsScan / questRun /
// questVideo / questBeat), which is the only quest automation proven to
// run inside Discord's mobile app:
//
// - One quest runs at a time; soonest expiring goes first.
// - Enrollment happens one quest at a time, spaced out, and a refusal
//   (rate limit, captcha, suspension) backs that quest off for hours
//   while a network failure only backs it off for minutes. Backoff is
//   honouring the server's retry_after when one is sent.
// - Video progress is paced at 1x like the real VideoQuestPlayer and is
//   always read back from the server's own reply, never assumed.
// - Play and Activity heartbeats go once a minute, and a terminal beat
//   is sent when a running quest is stopped mid-flight.
// - Stream quests are never touched: every implementation, desktop and
//   mobile alike, agrees they need a real Go Live session.
//
// Where Venus and this plugin differ is identity: Venus is a native
// patch set and can disguise heartbeat requests as the Windows desktop
// client; a plugin cannot, so heartbeat completion here is experimental
// (see quests.ts sendHeartbeat). Video and enrollment use the phone's
// own identity, which Discord accepts.

import { alert, debug, getQuestStore, log, notify } from "./api";
import { claimQuest, enrollQuest, fetchQuests, isExpired, questProgress, reportVideoProgress, resolveExecutablePath, sendHeartbeat } from "./quests";
import { getSettings, VIDEO_LEEWAY_SECONDS, videoPacing } from "./settings";
import { Quest } from "./types";

const VIDEO_TASKS = ["WATCH_VIDEO_ON_MOBILE", "WATCH_VIDEO"] as const;
const HEARTBEAT_TASKS: Record<string, { kind: "play" | "activity" }> = {
    PLAY_ON_DESKTOP: { kind: "play" },
    PLAY_ON_DESKTOP_V2: { kind: "play" },
    PLAY_ACTIVITY: { kind: "activity" },
};
const REFUSED_BACKOFF_MS = 6 * 60 * 60 * 1000;
const OFFLINE_BACKOFF_MS = 5 * 60 * 1000;
const HEARTBEAT_MS = 60_000;
const HEARTBEAT_TAIL_MS = 1_000;
const STALLED_BEATS_LIMIT = 5;

interface RunningQuest {
    questId: string;
    generation: number;
    beatingAsDesktopTask: boolean;
    terminated: boolean;
}

let generation = 0;
let lastKnownQuestCount = 0;
let scanTimer: ReturnType<typeof setInterval> | null = null;
let running: RunningQuest | null = null;
let enrolling = false;
const skipUntil = new Map<string, number>();
const notifiedCompleted = new Set<string>();
const executableByQuest = new Map<string, string | null>();

function sleep(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
}

function isActive(gen: number): boolean {
    return gen === generation;
}

/** Discord can pause quest access account-wide; the store flag is the same one Venus checks. */
function questAccessSuspended(): boolean {
    try {
        const store: any = getQuestStore();
        if (!store) return false;
        const value = store.isQuestAccessSuspended;
        return (typeof value === "function" ? value.call(store) : value) === true;
    } catch {
        return false;
    }
}

type TaskChoice =
    | { kind: "video"; taskType: string; target: number }
    | { kind: "play" | "activity"; taskType: string; target: number; applicationId: string }
    | null;

function chooseTask(quest: Quest, settings = getSettings()): TaskChoice {
    for (const type of VIDEO_TASKS) {
        const task = quest.tasks[type];
        if (task && task.target > 0) return { kind: "video", taskType: type, target: task.target };
    }
    if (settings.experimentalHeartbeats) {
        for (const [type, meta] of Object.entries(HEARTBEAT_TASKS)) {
            const task = quest.tasks[type];
            const applicationId = task?.applications?.[0]?.id;
            if (task && task.target > 0 && applicationId) {
                return { kind: meta.kind, taskType: type, target: task.target, applicationId };
            }
        }
    }
    return null;
}

async function runVideoQuest(quest: Quest, taskType: string, target: number, gen: number): Promise<boolean> {
    const settings = getSettings();
    const pacing = videoPacing(settings.speedMode);
    const enrolledAt = quest.userStatus?.enrolledAt ? Date.parse(quest.userStatus.enrolledAt) : NaN;
    if (!Number.isFinite(enrolledAt)) {
        log.warn(`Quest ${quest.id} has no enrollment time; cannot pace video progress.`);
        return false;
    }

    let credited = questProgress(quest, taskType);
    while (isActive(gen) && credited < target) {
        // The server's cap, per Venus / VideoQuestPlayer: elapsed wall
        // time since enrollment plus a small leeway. Never report ahead
        // of it; the server discards or flags progress that outruns it.
        const cap = Math.min(target, (Date.now() - enrolledAt) / 1000 + VIDEO_LEEWAY_SECONDS);
        const next = Math.min(cap, credited + pacing.stepSeconds);
        if (next <= credited) {
            await sleep(pacing.intervalMs);
            continue;
        }
        const ok = await reportVideoProgress(quest.id, next);
        debug(`video ${quest.id}: reported ${Math.floor(next)}s of ${target}s (credited was ${Math.floor(credited)}s), ok=${ok}`);
        if (!isActive(gen)) return false;
        if (!ok) return false;
        credited = next;
        if (credited >= target) break;
        await sleep(pacing.intervalMs);
    }
    return isActive(gen) && credited >= target;
}

async function runHeartbeatQuest(quest: Quest, choice: Extract<TaskChoice, { kind: "play" | "activity" }>, gen: number, entry: RunningQuest): Promise<boolean> {
    const { taskType, target, applicationId } = choice;
    if (!executableByQuest.has(quest.id)) {
        executableByQuest.set(quest.id, choice.kind === "play" ? await resolveExecutablePath(applicationId) : null);
    }
    const executablePath = executableByQuest.get(quest.id) ?? null;
    entry.beatingAsDesktopTask = true;

    let best = questProgress(quest, taskType);
    let stalled = 0;
    while (isActive(gen)) {
        const sentAt = Date.now();
        const reply = await sendHeartbeat(quest.id, applicationId, executablePath, false, taskType);
        debug(`heartbeat ${quest.id} (${taskType}): ok=${reply.ok}, HTTP ${reply.status}, progress=${reply.progressValue ?? "none"}, completed=${reply.completed}`);
        if (!isActive(gen)) return false;
        if (!reply.ok) {
            // The expected failure mode on a phone identity is a 401
            // (see quests.ts). Back the quest off instead of hammering.
            log.warn(`Heartbeat for quest ${quest.id} refused (HTTP ${reply.status}); disabling heartbeat completion for this quest for now.`);
            skipUntil.set(quest.id, Date.now() + REFUSED_BACKOFF_MS);
            return false;
        }
        if (reply.completed) return true;
        if (reply.progressValue != null) {
            if (reply.progressValue > best) { best = reply.progressValue; stalled = 0; }
            else if (++stalled >= STALLED_BEATS_LIMIT) {
                log.warn(`Discord stopped counting time for quest ${quest.id}; giving up for now.`);
                skipUntil.set(quest.id, Date.now() + OFFLINE_BACKOFF_MS * 6);
                return false;
            }
        }
        // Desktop's QuestProgressManager pacing, via Venus: one beat a
        // minute; when a minute or less remains, wait exactly the
        // remainder plus one second.
        const leftMs = Math.max(0, (target - best) * 1000);
        const wait = leftMs <= HEARTBEAT_MS ? leftMs + HEARTBEAT_TAIL_MS : HEARTBEAT_MS;
        await sleep(Math.max(0, wait - (Date.now() - sentAt)));
    }
    return false;
}

/** One last { terminal: true } beat when a heartbeat quest is stopped mid-flight, like desktop does. */
async function sendTerminalBeat(quest: Quest, choice: Extract<TaskChoice, { kind: "play" | "activity" }>): Promise<void> {
    try {
        await sendHeartbeat(quest.id, choice.applicationId, executableByQuest.get(quest.id) ?? null, true, choice.taskType);
    } catch (error) {
        log.warn("Terminal heartbeat failed", error);
    }
}

async function scan(gen: number): Promise<void> {
    if (!isActive(gen)) return;
    const settings = getSettings();

    if (questAccessSuspended()) {
        log.warn("Discord has paused Quests on this account (isQuestAccessSuspended). Engine idle.");
        return;
    }

    let quests: Quest[];
    try {
        quests = await fetchQuests();
    } catch (error) {
        log.error("Quest fetch failed", error);
        return;
    }
    lastKnownQuestCount = quests.length;
    debug(`scan: ${quests.length} quests fetched; autoEnroll=${settings.autoEnroll}, autoComplete=${settings.autoComplete}, autoClaim=${settings.autoClaim}, speedMode=${settings.speedMode}, heartbeats=${settings.experimentalHeartbeats}`);
    if (!isActive(gen) || !quests.length) return;

    const now = Date.now();
    // Per quest skip reasons, debug only: why each quest is left alone.
    for (const quest of quests) {
        if (isExpired(quest)) debug(`scan: skipping quest ${quest.id} (${quest.name}): expired at ${quest.expiresAt}`);
        else if ((skipUntil.get(quest.id) ?? 0) > now) debug(`scan: skipping quest ${quest.id} (${quest.name}): in backoff for another ${Math.ceil(((skipUntil.get(quest.id) ?? 0) - now) / 1000)}s`);
        else if (quest.userStatus?.claimedAt) debug(`scan: skipping quest ${quest.id} (${quest.name}): already completed and claimed`);
        else if (!quest.userStatus?.enrolledAt && !quest.userStatus?.completedAt && chooseTask(quest) === null) debug(`scan: skipping quest ${quest.id} (${quest.name}): no phone-completable task`);
    }
    const usable = quests
        .filter(q => !isExpired(q) && (skipUntil.get(q.id) ?? 0) <= now)
        .sort((a, b) => (a.expiresAt ? Date.parse(a.expiresAt) : Infinity) - (b.expiresAt ? Date.parse(b.expiresAt) : Infinity));

    // Claim pass (opt in, off by default; see settings.ts).
    if (settings.autoClaim) {
        for (const quest of usable) {
            if (quest.userStatus?.completedAt && !quest.userStatus.claimedAt) {
                const ok = await claimQuest(quest.id);
                debug(`scan: claim for quest ${quest.id} (${quest.name}) -> ok=${ok}`);
                if (ok) notify(`Claimed the reward for "${quest.name}".`);
                if (!isActive(gen)) return;
            }
        }
    }

    // Completion notifications for quests finished by any means.
    for (const quest of usable) {
        if (quest.userStatus?.completedAt && !quest.userStatus.claimedAt && !notifiedCompleted.has(quest.id)) {
            notifiedCompleted.add(quest.id);
            alert("Quest completed", `"${quest.name}" is complete. Claim its reward in the Quests screen.`);
        }
    }

    if (running) {
        debug(`scan: quest ${running.questId} is already running; skipping enroll and run passes`);
        return; // one quest at a time, like Venus
    }

    // Enroll the soonest expiring eligible quest, one per scan.
    if (settings.autoEnroll && !enrolling) {
        const candidate = usable.find(q => !q.userStatus?.enrolledAt && !q.userStatus?.completedAt && chooseTask(q) !== null);
        if (candidate) {
            debug(`scan: enrolling in quest ${candidate.id} (${candidate.name})`);
            enrolling = true;
            const ok = await enrollQuest(candidate.id);
            enrolling = false;
            debug(`scan: enroll for quest ${candidate.id} -> ok=${ok}`);
            if (!isActive(gen)) return;
            if (ok) {
                log.info(`Enrolled in quest ${candidate.id} (${candidate.name}).`);
                // Refresh once so the run pass below sees the enrollment.
                quests = await fetchQuests().catch(() => quests);
                const refreshed = quests.find(q => q.id === candidate.id);
                if (refreshed) Object.assign(candidate, refreshed);
            } else {
                debug(`scan: enroll for quest ${candidate.id} failed; backing off for ${OFFLINE_BACKOFF_MS / 60000} minutes`);
                skipUntil.set(candidate.id, Date.now() + OFFLINE_BACKOFF_MS);
                return;
            }
        } else {
            debug("scan: no unenrolled quest with a phone-completable task to enroll in");
        }
    }

    // Run the soonest expiring enrolled, unfinished quest.
    if (!settings.autoComplete) {
        debug("scan: autoComplete is off; skipping the run pass");
        return;
    }
    const runnable = usable.find(q => q.userStatus?.enrolledAt && !q.userStatus.completedAt && chooseTask(q) !== null);
    if (!runnable) {
        debug("scan: no enrolled, unfinished quest with a phone-completable task to run");
        return;
    }
    const choice = chooseTask(runnable);
    if (!choice) return;

    const entry: RunningQuest = { questId: runnable.id, generation: gen, beatingAsDesktopTask: false, terminated: false };
    running = entry;
    log.info(`Completing quest ${runnable.id} (${runnable.name}) via ${choice.kind} task ${choice.taskType}, target ${choice.target}.`);
    try {
        const done = choice.kind === "video"
            ? await runVideoQuest(runnable, choice.taskType, choice.target, gen)
            : await runHeartbeatQuest(runnable, choice, gen, entry);
        if (done && isActive(gen)) {
            notify(`KornolQuest finished "${runnable.name}".`);
            skipUntil.set(runnable.id, Date.now() + 10 * 60 * 1000);
        }
    } catch (error) {
        log.error(`Completing quest ${runnable.id} failed`, error);
        skipUntil.set(runnable.id, Date.now() + OFFLINE_BACKOFF_MS);
    } finally {
        if (running === entry) running = null;
    }
}

export function startEngine(): void {
    stopEngine();
    const gen = generation;
    const intervalSeconds = Math.max(15, getSettings().pollIntervalSeconds || 60);
    // First scan shortly after load, then on the configured interval.
    setTimeout(() => { void scan(gen); }, 5_000);
    scanTimer = setInterval(() => { void scan(gen); }, intervalSeconds * 1000);
    log.info(`KornolQuest engine started (scan every ${intervalSeconds}s).`);
}

export function stopEngine(): void {
    generation++;
    if (scanTimer) {
        clearInterval(scanTimer);
        scanTimer = null;
    }
    const entry = running;
    running = null;
    if (entry && entry.beatingAsDesktopTask && !entry.terminated) {
        entry.terminated = true;
        // Best effort terminal beat for the quest that was mid-flight.
        void (async () => {
            const quests = await fetchQuests().catch(() => [] as Quest[]);
            const quest = quests.find(q => q.id === entry.questId);
            const choice = quest ? chooseTask(quest) : null;
            if (quest && choice && choice.kind !== "video") await sendTerminalBeat(quest, choice);
        })();
    }
    log.info("KornolQuest engine stopped.");
}

/** One manual scan, exposed for the settings page's "Run now" row. */
export function runScanNow(): void {
    void scan(generation);
}

/** Quest count from the most recent scan or listing, for the diagnostics section. */
export function getTrackedQuestCount(): number {
    return lastKnownQuestCount;
}

/** Snapshot of current quests for the settings page list. */
export async function listQuestsForDisplay(): Promise<Array<{ name: string; detail: string }>> {
    const quests = await fetchQuests().catch(() => [] as Quest[]);
    lastKnownQuestCount = quests.length;
    return quests.map(quest => {
        const status = quest.userStatus;
        let detail = "Not enrolled";
        if (status?.claimedAt) detail = "Claimed";
        else if (status?.completedAt) detail = "Completed, unclaimed";
        else if (status?.enrolledAt) {
            const choice = chooseTask(quest);
            if (choice) {
                const progress = questProgress(quest, choice.taskType);
                detail = `Enrolled, ${Math.floor(progress)} / ${choice.target} (${choice.kind})`;
            } else {
                detail = "Enrolled, no phone-completable task";
            }
        }
        if (quest.expiresAt) detail += `, expires ${quest.expiresAt.slice(0, 10)}`;
        return { name: quest.name, detail };
    });
}
