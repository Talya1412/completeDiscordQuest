/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// The single source of truth for the KornolQuest version. Bump this when
// releasing, regenerate update.json from the shipped files, and tag the
// release with the same number.
export const KORNOLQUEST_VERSION = "1.1.0";

export const KORNOLQUEST_REPO = "Talya1412/completeDiscordQuest";
export const KORNOLQUEST_PLUGIN_DIR = "kornolquest";

export const UPDATE_MANIFEST_URL = `https://raw.githubusercontent.com/${KORNOLQUEST_REPO}/main/${KORNOLQUEST_PLUGIN_DIR}/update.json`;
export const UPDATE_FILE_BASE_URL = `https://raw.githubusercontent.com/${KORNOLQUEST_REPO}/main/${KORNOLQUEST_PLUGIN_DIR}/`;
export const KORNOLQUEST_RELEASES_URL = `https://github.com/${KORNOLQUEST_REPO}/releases`;
export const KORNOLQUEST_LATEST_RELEASE_URL = `https://github.com/${KORNOLQUEST_REPO}/releases/tag/kornolquest-v${KORNOLQUEST_VERSION}`;

export interface UpdateManifestFile {
    path: string;
    sha256: string;
}

export interface UpdateManifest {
    version: string;
    files: UpdateManifestFile[];
}

// Parses "1.2.3" (optionally "v1.2.3" or with a "-suffix") into numeric
// parts. Returns null for anything that is not a plain dotted version.
export function parseVersion(version: string): [number, number, number] | null {
    const match = /^v?(\d+)\.(\d+)\.(\d+)(?:[-+].*)?$/.exec(version.trim());

    if (!match) {
        return null;
    }

    return [Number(match[1]), Number(match[2]), Number(match[3])];
}

// Simple semver compare: -1 when a < b, 0 when equal, 1 when a > b.
// Unparseable versions compare as 0.0.0 so a broken remote manifest can
// never look newer than a real local version.
export function compareVersions(a: string, b: string): number {
    const partsA = parseVersion(a) ?? [0, 0, 0];
    const partsB = parseVersion(b) ?? [0, 0, 0];

    for (let i = 0; i < 3; i++) {
        if (partsA[i] !== partsB[i]) {
            return partsA[i] < partsB[i] ? -1 : 1;
        }
    }

    return 0;
}

export function isNewerVersion(remote: string, local: string): boolean {
    return parseVersion(remote) !== null && compareVersions(remote, local) > 0;
}

export function isUpdateManifest(value: unknown): value is UpdateManifest {
    if (value == null || typeof value !== "object") {
        return false;
    }

    const manifest = value as { version?: unknown; files?: unknown; };

    if (typeof manifest.version !== "string" || parseVersion(manifest.version) === null) {
        return false;
    }

    if (!Array.isArray(manifest.files) || manifest.files.length === 0) {
        return false;
    }

    return manifest.files.every(file =>
        file != null
        && typeof file === "object"
        && typeof (file as UpdateManifestFile).path === "string"
        && (file as UpdateManifestFile).path.length > 0
        && typeof (file as UpdateManifestFile).sha256 === "string"
        && /^[0-9a-f]{64}$/i.test((file as UpdateManifestFile).sha256)
    );
}
