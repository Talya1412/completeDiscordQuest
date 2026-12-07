/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// PORT: Universal replacement for Equicord's "@api/AudioPlayer", which plain
// Vencord does not ship. This module implements the small subset of that API
// KornolQuest uses (playAudio, createAudioPlayer, defaultAudioNames and the
// AudioPlayerInterface/AudioPlayerOptions types) on top of a plain
// HTMLAudioElement, so it behaves the same on Vencord and Equicord.
// Discord's built in sound names (e.g. "discodo") are resolved through the
// webpack require context that bundles Discord's .mp3 assets. That context is
// part of Discord itself, not of either client mod, and is looked up lazily
// through "@webpack", which both clients provide. If the context cannot be
// found, named sounds silently fail (the onError handler still fires) while
// URLs and data URIs keep working.

import { findLazy } from "@webpack";

export type AudioCallback = () => void;
export type AudioErrorHandler = (error: Error) => void;

export interface AudioPlayerOptions {
    /** The volume of the audio, between 0 and 100, defaulting to 100. */
    volume?: number;
    /** The playback speed of the audio, between 0.0625 and 16, defaulting to 1. */
    speed?: number;
    /** Whether to preload the audio as soon as the player is created. */
    preload?: boolean;
    /** Whether the audio element is persistent and not recreated for every playback. If persistent, you must call delete() to free the memory. Defaults to false. */
    persistent?: boolean;
    /** An optional callback that is called every time the audio finishes playing. */
    onEnded?: AudioCallback;
    /** An optional error handler that is called when an error occurs during audio playback. */
    onError?: AudioErrorHandler;
}

export interface AudioPlayerInterface {
    /** The internal Discord audio filename (e.g. "discodo"), a data URI, or an external URL. */
    audio: string;
    /** The duration of the audio in seconds, or null if not yet loaded. */
    readonly duration: Promise<number> | null;
    /** The current time of the audio in seconds, or null if not yet loaded. */
    time: Promise<number> | null;
    /** The paused state of the audio, or null if not yet loaded. */
    paused: Promise<boolean> | null;
    /** The muted state of the audio, or null if not yet loaded. */
    muted: Promise<boolean> | null;
    /** The volume of the audio between 0 and 100. */
    volume: number;
    /** The playback speed of the audio between 0.0625 and 16. */
    speed: number;
    /** Whether to load the audio immediately. */
    preload: boolean;
    /** Whether the audio element is persistent and not recreated for every playback. */
    persistent: boolean;
    /** Preloads the audio before playback. */
    load(): void;
    /** Sets the audio to loop until paused or stopped. */
    loop(): void;
    /** Plays the audio. */
    play(): void;
    /** Pauses the audio. */
    pause(): void;
    /** Stops the audio. */
    stop(): void;
    /** Plays the audio from the beginning. */
    restart(): void;
    /** Seeks to a specific time in seconds. */
    seek(time: number): void;
    /** Mutes the audio. */
    mute(): void;
    /** Unmutes the audio. */
    unmute(): void;
    /** Deletes the audio element. Necessary if persistent is true. */
    delete(): void;
}

interface SoundContext {
    (id: string): unknown;
    keys(): string[];
    resolve(id: string): string;
    id: string;
}

// Same lookup Equicord's AudioPlayer uses to enumerate Discord's sounds.
const findSoundContext = findLazy((m: any) => m?.resolve && m?.id && typeof m?.keys === "function" && m.keys().some((k: string) => k.endsWith(".mp3"))) as unknown as SoundContext;

function getSoundContext(): SoundContext | null {
    try {
        // Touching .keys() forces the lazy proxy to resolve; it throws if the
        // module has not been found yet.
        return findSoundContext.keys() ? findSoundContext : null;
    } catch {
        return null;
    }
}

function resolveAudioSource(audio: string): string | null {
    if (/^(?:https?:|data:|blob:)/i.test(audio)) {
        return audio;
    }

    const context = getSoundContext();

    if (!context) {
        return null;
    }

    try {
        const key = context.keys().find(k => {
            const match = k.match(/((?:\w|-)+)\.mp3$/);
            return match?.[1] === audio;
        });

        if (!key) {
            return null;
        }

        const mod: any = context(key);

        if (typeof mod === "string") {
            return mod;
        }

        if (typeof mod?.default === "string") {
            return mod.default;
        }
    } catch { }

    return null;
}

/** Returns an array of all internal Discord audio filenames. */
export function defaultAudioNames(): string[] {
    const context = getSoundContext();

    if (!context) {
        return [];
    }

    try {
        return context.keys()
            .map(key => key.match(/((?:\w|-)+)\.mp3$/)?.[1] ?? null)
            .filter(Boolean) as string[];
    } catch {
        return [];
    }
}

class UniversalAudioPlayer implements AudioPlayerInterface {
    private element: HTMLAudioElement | null = null;
    private readonly options: AudioPlayerOptions;
    private _volume: number;
    private _speed: number;
    private _persistent: boolean;
    private _preload: boolean;
    private failed = false;

    constructor(
        public audio: string,
        options: AudioPlayerOptions = {}
    ) {
        this.options = options;
        this._volume = Math.max(0, Math.min(100, options.volume ?? 100));
        this._speed = Math.max(0.0625, Math.min(16, options.speed ?? 1));
        this._persistent = options.persistent ?? false;
        this._preload = options.preload ?? false;

        if (this._preload || this._persistent) {
            this.load();
        }
    }

    get volume(): number { return this._volume; }
    set volume(value: number) {
        this._volume = Math.max(0, Math.min(100, value));
        if (this.element) this.element.volume = this._volume / 100;
    }

    get speed(): number { return this._speed; }
    set speed(value: number) {
        this._speed = Math.max(0.0625, Math.min(16, value));
        if (this.element) this.element.playbackRate = this._speed;
    }

    get preload(): boolean { return this._preload; }
    set preload(value: boolean) {
        this._preload = value;
        if (value) this.load();
    }

    get persistent(): boolean { return this._persistent; }
    set persistent(value: boolean) { this._persistent = value; }

    get time(): Promise<number> | null {
        return this.element ? Promise.resolve(this.element.currentTime) : null;
    }
    set time(value: number) { this.seek(value); }

    get paused(): Promise<boolean> | null {
        return this.element ? Promise.resolve(this.element.paused) : null;
    }
    set paused(value: boolean) { value ? this.pause() : this.play(); }

    get muted(): Promise<boolean> | null {
        return this.element ? Promise.resolve(this.element.muted) : null;
    }
    set muted(value: boolean) {
        if (this.element) this.element.muted = value;
    }

    get duration(): Promise<number> | null {
        return this.element ? Promise.resolve(this.element.duration) : null;
    }

    private ensureElement(): HTMLAudioElement | null {
        if (this.element) {
            return this.element;
        }

        if (this.failed) {
            return null;
        }

        const source = resolveAudioSource(this.audio);

        if (!source) {
            this.failed = true;
            this.options.onError?.(new Error(`Could not resolve audio source: ${this.audio}`));
            return null;
        }

        const element = new Audio(source);
        element.volume = this._volume / 100;
        element.playbackRate = this._speed;
        element.preload = "auto";
        element.addEventListener("ended", () => {
            this.options.onEnded?.();
            if (!this._persistent) {
                this.destroyElement();
            }
        });
        element.addEventListener("error", () => {
            this.options.onError?.(new Error(`Could not play audio: ${this.audio}`));
        });

        this.element = element;
        return element;
    }

    private destroyElement(): void {
        if (!this.element) {
            return;
        }

        this.element.pause();
        this.element.removeAttribute("src");
        this.element.load();
        this.element = null;
    }

    load(): void {
        this.ensureElement()?.load();
    }

    loop(): void {
        const element = this.ensureElement();
        if (element) element.loop = true;
    }

    play(): void {
        const element = this.ensureElement();
        if (element) void element.play().catch(() => { });
    }

    pause(): void {
        this.element?.pause();
    }

    stop(): void {
        if (!this.element) {
            return;
        }

        this.element.pause();
        this.element.currentTime = 0;

        if (!this._persistent) {
            this.destroyElement();
        }
    }

    restart(): void {
        const element = this.ensureElement();
        if (!element) {
            return;
        }

        element.currentTime = 0;
        void element.play().catch(() => { });
    }

    seek(time: number): void {
        if (this.element) this.element.currentTime = time;
    }

    mute(): void {
        if (this.element) this.element.muted = true;
    }

    unmute(): void {
        if (this.element) this.element.muted = false;
    }

    delete(): void {
        this.destroyElement();
    }
}

/**
 * Creates an audio player.
 * @param audio The internal Discord audio filename (e.g. "discodo"), a data URI, or an external URL that follows the CSP.
 * @param options Additional options for the audio player (volume is between 0 and 100).
 */
export function createAudioPlayer(audio: string, options: AudioPlayerOptions = {}): AudioPlayerInterface {
    return new UniversalAudioPlayer(audio, options);
}

/** Plays an audio instantly and returns the player. */
export function playAudio(audio: string, options: AudioPlayerOptions = {}): AudioPlayerInterface {
    const player = createAudioPlayer(audio, options);
    player.play();
    return player;
}
