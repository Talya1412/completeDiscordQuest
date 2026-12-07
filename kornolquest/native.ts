/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { createHash } from "crypto";
import { BrowserWindow, type IpcMainInvokeEvent } from "electron";
import { constants as fsConstants, promises as fsp } from "fs";
import { dirname, join } from "path";

const allowedOrigins = new Set(["https://discord.com", "https://canary.discord.com", "https://ptb.discord.com"]);
const requestTimeoutMs = 30_000;

export function canOpenDevTools(event: IpcMainInvokeEvent): boolean {
    return !event.sender.isDestroyed();
}

export function openDevTools(event: IpcMainInvokeEvent): boolean {
    if (!canOpenDevTools(event)) {
        return false;
    }

    const window = BrowserWindow.fromWebContents(event.sender);

    if (event.sender.isDevToolsOpened()) {
        window?.focus();

        return true;
    }

    event.sender.openDevTools();

    return true;
}

export async function complete(event: IpcMainInvokeEvent, appId: string, authCode: string, questTarget: number, questId: string, proxyTicket?: string): Promise<{ success: boolean; error: string | null; }> {
    if (!isTrustedSender(event)) {
        return { success: false, error: "Untrusted request sender." };
    }

    if (!isSnowflake(appId) || !isSnowflake(questId) || !isAuthCode(authCode) || !isQuestTarget(questTarget) || !isProxyTicket(proxyTicket)) {
        return { success: false, error: "Invalid completion arguments." };
    }

    const origin = new URL(`https://${appId}.discordsays.com/`);
    const activityReferrer = getActivityReferrer(origin, proxyTicket);
    const signal = AbortSignal.timeout(requestTimeoutMs);
    const authorization = await authorize(origin, authCode, questId, activityReferrer, signal);

    if (!authorization.token) {
        return { success: false, error: "AUTH: " + authorization.error };
    }

    if (!isTrustedSender(event)) {
        return { success: false, error: "Request sender is no longer available." };
    }

    const progressResult = await progress(origin, authorization.token, questTarget, questId, activityReferrer, signal);

    if (!progressResult.success) {
        return { success: false, error: "PROGRESS: " + progressResult.error };
    }

    return { success: true, error: null };
}

// ---------------------------------------------------------------------------
// Self update (KornolQuest 1.1.0)
//
// The update URLs are constants here, never renderer input, so a compromised
// or buggy renderer cannot point the writer at another repository. The flow
// is: locate the source checkout, download the manifest, download and
// sha256-verify EVERY listed file in memory, and only then write. Writes go
// to a temp sibling first and are renamed over the target, each previous
// file is kept as "<file>.bak", and a mid-write failure rolls back the
// files written so far from those backups.
// ---------------------------------------------------------------------------

const UPDATE_MANIFEST_URL = "https://raw.githubusercontent.com/Talya1412/completeDiscordQuest/main/kornolquest/update.json";
const UPDATE_FILE_BASE_URL = "https://raw.githubusercontent.com/Talya1412/completeDiscordQuest/main/kornolquest/";
const updateTimeoutMs = 60_000;
const maxUpdateFiles = 200;
const maxUpdateFileBytes = 5 * 1024 * 1024;
const maxUpdateTotalBytes = 20 * 1024 * 1024;

export interface ApplyUpdateResult {
    success: boolean;
    error: string | null;
    version: string | null;
    filesWritten: number;
    pluginDir: string | null;
}

interface RemoteUpdateFile {
    path: string;
    sha256: string;
    contents: Buffer;
}

function applyUpdateFailure(error: string, pluginDir: string | null = null): ApplyUpdateResult {
    return { success: false, error, version: null, filesWritten: 0, pluginDir };
}

function isSafeUpdatePath(path: string): boolean {
    if (typeof path !== "string" || path.length === 0 || path.length > 200) {
        return false;
    }

    if (path.startsWith("/") || path.includes("\\") || path.includes("\0")) {
        return false;
    }

    return path.split("/").every(segment => segment.length > 0 && segment !== "." && segment !== "..");
}

function parseRemoteManifest(data: unknown): { version: string; files: { path: string; sha256: string; }[]; } | null {
    if (data == null || typeof data !== "object") {
        return null;
    }

    const manifest = data as { version?: unknown; files?: unknown; };

    if (typeof manifest.version !== "string" || !/^\d+\.\d+\.\d+$/.test(manifest.version)) {
        return null;
    }

    if (!Array.isArray(manifest.files) || manifest.files.length === 0 || manifest.files.length > maxUpdateFiles) {
        return null;
    }

    const files: { path: string; sha256: string; }[] = [];

    for (const file of manifest.files) {
        if (file == null || typeof file !== "object") {
            return null;
        }

        const { path, sha256 } = file as { path?: unknown; sha256?: unknown; };

        if (!isSafeUpdatePath(path as string) || typeof sha256 !== "string" || !/^[0-9a-f]{64}$/i.test(sha256)) {
            return null;
        }

        files.push({ path: path as string, sha256: (sha256 as string).toLowerCase() });
    }

    return { version: manifest.version, files };
}

async function findPluginDir(): Promise<string | null> {
    const seen = new Set<string>();
    const starts = [__dirname, process.cwd()];

    for (const start of starts) {
        let dir = start;

        for (let depth = 0; depth < 6; depth++) {
            const candidate = join(dir, "src", "userplugins", "kornolquest");

            if (!seen.has(candidate)) {
                seen.add(candidate);

                try {
                    if ((await fsp.stat(candidate)).isDirectory()) {
                        return candidate;
                    }
                } catch { }
            }

            const parent = dirname(dir);

            if (parent === dir) {
                break;
            }

            dir = parent;
        }
    }

    return null;
}

export async function applyUpdate(event: IpcMainInvokeEvent): Promise<ApplyUpdateResult> {
    if (!isTrustedSender(event)) {
        return applyUpdateFailure("Untrusted request sender.");
    }

    const pluginDir = await findPluginDir();

    if (!pluginDir) {
        return applyUpdateFailure("Could not find a src/userplugins/kornolquest folder for this install. Self update only works for source checkout installs.");
    }

    try {
        await fsp.access(pluginDir, fsConstants.W_OK);
    } catch {
        return applyUpdateFailure("The plugin folder was found but is not writable.", pluginDir);
    }

    let manifest: { version: string; files: { path: string; sha256: string; }[]; } | null;

    try {
        const response = await fetch(UPDATE_MANIFEST_URL, {
            headers: { "cache-control": "no-cache" },
            redirect: "follow",
            signal: AbortSignal.timeout(updateTimeoutMs),
        });

        if (!response.ok) {
            return applyUpdateFailure(`Update manifest request failed with HTTP ${response.status}.`, pluginDir);
        }

        manifest = parseRemoteManifest(await response.json());
    } catch {
        return applyUpdateFailure("Could not download the update manifest.", pluginDir);
    }

    if (!manifest) {
        return applyUpdateFailure("The update manifest has an unexpected format.", pluginDir);
    }

    // Download and verify everything before touching the disk.
    const downloads: RemoteUpdateFile[] = [];
    let totalBytes = 0;

    for (const file of manifest.files) {
        let contents: Buffer;

        try {
            const url = UPDATE_FILE_BASE_URL + file.path.split("/").map(encodeURIComponent).join("/");
            const response = await fetch(url, {
                redirect: "follow",
                signal: AbortSignal.timeout(updateTimeoutMs),
            });

            if (!response.ok) {
                return applyUpdateFailure(`Downloading ${file.path} failed with HTTP ${response.status}. Nothing was changed.`, pluginDir);
            }

            contents = Buffer.from(await response.arrayBuffer());
        } catch {
            return applyUpdateFailure(`Downloading ${file.path} failed. Nothing was changed.`, pluginDir);
        }

        if (contents.length > maxUpdateFileBytes) {
            return applyUpdateFailure(`${file.path} is larger than the per-file update limit. Nothing was changed.`, pluginDir);
        }

        totalBytes += contents.length;

        if (totalBytes > maxUpdateTotalBytes) {
            return applyUpdateFailure("The update is larger than the total size limit. Nothing was changed.", pluginDir);
        }

        const digest = createHash("sha256").update(contents).digest("hex");

        if (digest !== file.sha256) {
            return applyUpdateFailure(`Hash mismatch for ${file.path}. Nothing was changed.`, pluginDir);
        }

        downloads.push({ ...file, contents });
    }

    // All files verified: write them, keeping a .bak of each replaced file
    // and rolling back on any write failure.
    const written: { target: string; backup: string | null; }[] = [];

    try {
        for (const file of downloads) {
            const target = join(pluginDir, ...file.path.split("/"));
            const backup = `${target}.bak`;
            const temp = `${target}.kqtmp`;

            await fsp.mkdir(dirname(target), { recursive: true });

            let hadPrevious = false;

            try {
                await fsp.copyFile(target, backup);
                hadPrevious = true;
            } catch { }

            await fsp.writeFile(temp, file.contents);
            await fsp.rename(temp, target);
            written.push({ target, backup: hadPrevious ? backup : null });
        }
    } catch {
        for (const entry of written.reverse()) {
            try {
                if (entry.backup) {
                    await fsp.copyFile(entry.backup, entry.target);
                } else {
                    await fsp.rm(entry.target, { force: true });
                }
            } catch { }
        }

        return applyUpdateFailure("Writing the update failed and the previous files were restored. Nothing was changed.", pluginDir);
    }

    return {
        success: true,
        error: null,
        version: manifest.version,
        filesWritten: written.length,
        pluginDir,
    };
}

function isTrustedSender(event: IpcMainInvokeEvent): boolean {
    if (event.sender.isDestroyed()) {
        return false;
    }

    const frame = event.senderFrame;

    return frame != null && frame === event.sender.mainFrame && allowedOrigins.has(frame.origin);
}

function isSnowflake(value: unknown): value is string {
    return typeof value === "string" && /^[1-9]\d{0,19}$/.test(value) && BigInt(value) <= 0xffffffffffffffffn;
}

function isAuthCode(value: unknown): value is string {
    return typeof value === "string" && /^[A-Za-z0-9]+$/.test(value);
}

function isAuthToken(value: unknown): value is string {
    return typeof value === "string" && /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(value);
}

function isQuestTarget(value: unknown): value is number {
    return typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= Number.MAX_SAFE_INTEGER;
}

function isProxyTicket(value: unknown): value is string | undefined {
    return value === undefined || (typeof value === "string" && /^[A-Za-z0-9+/]+={0,2}\.[A-Za-z0-9+/]+={0,2}$/.test(value));
}

function getActivityReferrer(origin: URL, proxyTicket?: string): string | undefined {
    if (!proxyTicket) {
        return undefined;
    }

    const referrer = new URL(origin);
    referrer.searchParams.set("instance_id", "example-cl-instance");
    referrer.searchParams.set("platform", "desktop");
    referrer.searchParams.set("discord_proxy_ticket", proxyTicket);

    return referrer.toString();
}

function getActivityHeaders(questId: string, authToken: string = "", activityReferrer?: string): Record<string, string> {
    const headers: Record<string, string> = {
        "Content-Type": "application/json",
        "X-Auth-Token": authToken,
        "X-Discord-Quest-ID": questId,
    };

    if (activityReferrer) {
        headers.Referer = activityReferrer;
    }

    return headers;
}

async function authorize(origin: URL, authCode: string, questId: string, activityReferrer: string | undefined, signal: AbortSignal): Promise<{ token: string | null; error: string | null; }> {
    try {
        const options: RequestInit = {
            headers: getActivityHeaders(questId, "", activityReferrer),
            body: JSON.stringify({ code: authCode }),
            method: "POST",
            redirect: "error",
            signal,
        };

        const response = await fetch(new URL("/.proxy/acf/authorize", origin), options);

        if (!response.ok) {
            await response.body?.cancel();
            return { token: null, error: `HTTP ${response.status}.` };
        }

        const data: unknown = await response.json();

        if (data == null || typeof data !== "object" || !("token" in data) || !isAuthToken(data.token)) {
            return { token: null, error: "Invalid authorization response." };
        }

        return { token: data.token, error: null };
    } catch {
        return { token: null, error: "Request failed or timed out." };
    }
}

async function progress(origin: URL, authToken: string, questTarget: number, questId: string, activityReferrer: string | undefined, signal: AbortSignal): Promise<{ success: boolean; error: string | null; }> {
    try {
        const options: RequestInit = {
            headers: getActivityHeaders(questId, authToken, activityReferrer),
            body: JSON.stringify({ progress: questTarget, quest_id: questId }),
            method: "POST",
            redirect: "error",
            signal,
        };

        const response = await fetch(new URL("/.proxy/acf/quest/progress", origin), options);
        let detail = await response.text();
        let data: unknown = null;

        try {
            data = JSON.parse(detail);
        } catch { }

        if (response.ok && data != null && typeof data === "object" && "status" in data && data.status === "ok") {
            return { success: true, error: null };
        }

        const proxyTicket = activityReferrer ? new URL(activityReferrer).searchParams.get("discord_proxy_ticket") : null;

        for (const secret of [authToken, activityReferrer, proxyTicket]) {
            if (secret) {
                detail = detail.replaceAll(secret, "[redacted]").replaceAll(encodeURIComponent(secret), "[redacted]");
            }
        }

        return { success: false, error: `HTTP ${response.status}. ${detail || "Empty progress response."}` };
    } catch {
        return { success: false, error: "Request failed or timed out." };
    }
}
