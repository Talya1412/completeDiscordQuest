/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// PORT: Equicord re-exports Discord's QuestStore from "@webpack/common";
// plain Vencord's common stores do not include it. Both clients do provide
// findStoreLazy in "@webpack", and the store itself is part of Discord, so
// looking it up by name here gives the identical store object on both
// clients. The QuestStore type comes from ../types/quest because plain
// Vencord's discord-types package has no Quest typings.

import { findStoreLazy } from "@webpack";

import type { QuestStore as QuestStoreType } from "../types/quest";

export const QuestStore = findStoreLazy("QuestStore") as unknown as QuestStoreType;
