/*
 * Questify, a Discord client mod plugin
 * Copyright (c) 2026 Etorix and contributors
 * Mobile port by Talya
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// Settings screen, built from the client's own form components
// (@vendetta/ui/components Forms), the standard settings surface for
// Vendetta-lineage plugins. Every component is looked up defensively:
// if a client build renames a form control, the page degrades to text
// rows instead of crashing the settings UI.

import { React } from "@vendetta/metro/common";
import { useProxy } from "@vendetta/storage";
import { storage } from "@vendetta/plugin";
import { Forms } from "@vendetta/ui/components";
import { getSettings, updateSettings } from "./settings";
import { listQuestsForDisplay, runScanNow } from "./engine";
import { SpeedMode } from "./types";

// vendetta-types only declares a subset of the Forms surface; the real
// components exist across the lineage, so destructure through any and
// keep the runtime guards below.
const { FormSection, FormRow, FormSwitchRow, FormText, FormDivider } = (Forms ?? {}) as any;

function Section({ title, children }: any) {
    if (FormSection) return <FormSection title={title}>{children}</FormSection>;
    return <>{children}</>;
}

function SwitchRow({ label, subLabel, settingKey }: any) {
    const settings = getSettings();
    const value = !!settings[settingKey as keyof typeof settings];
    if (FormSwitchRow) {
        return (
            <FormSwitchRow
                label={label}
                subLabel={subLabel}
                value={value}
                onValueChange={(next: boolean) => updateSettings({ [settingKey]: next })}
            />
        );
    }
    if (FormRow) {
        return (
            <FormRow
                label={label}
                subLabel={`${subLabel ?? ""} Currently ${value ? "on" : "off"}.`}
                onPress={() => updateSettings({ [settingKey]: !value })}
            />
        );
    }
    return null;
}

const SPEED_MODES: Array<{ mode: SpeedMode; label: string; subLabel: string }> = [
    { mode: "realtime", label: "Realtime", subLabel: "Reports video progress exactly like the real player, in small steps." },
    { mode: "balanced", label: "Balanced", subLabel: "Slightly larger reports, fewer requests. Same server side speed cap." },
    { mode: "fast", label: "Fast", subLabel: "Largest report steps. Cannot outrun the server's elapsed time cap; fewer, chunkier reports only." },
];

export default function SettingsPage() {
    useProxy(storage);
    const settings = getSettings();
    const [quests, setQuests] = React.useState<Array<{ name: string; detail: string }> | null>(null);

    const loadQuests = () => {
        listQuestsForDisplay().then(setQuests).catch(() => setQuests([]));
    };

    return (
        <>
            <Section title="Automation">
                <SwitchRow label="Auto enroll" subLabel="Accept new quests automatically, one at a time, soonest expiring first." settingKey="autoEnroll" />
                {FormDivider && <FormDivider />}
                <SwitchRow label="Auto complete" subLabel="Complete enrolled quests in the background. Video quests run at the pace of the real player." settingKey="autoComplete" />
                {FormDivider && <FormDivider />}
                <SwitchRow label="Auto claim rewards" subLabel="Off by default, like desktop Questify and Venus: claiming is the one step they leave to a manual tap." settingKey="autoClaim" />
            </Section>

            <Section title="Video speed">
                {SPEED_MODES.map(({ mode, label, subLabel }) => (
                    FormRow ? (
                        <FormRow
                            key={mode}
                            label={label}
                            subLabel={subLabel}
                            trailing={settings.speedMode === mode ? "Selected" : undefined}
                            onPress={() => updateSettings({ speedMode: mode })}
                        />
                    ) : null
                ))}
            </Section>

            <Section title="Experimental">
                <SwitchRow
                    label="Play and Activity heartbeats"
                    subLabel="Tries to complete Play and Activity quests with desktop style heartbeats. Discord usually refuses play time reported with a phone identity (HTTP 401), so this mostly does not work from a plugin. Off by default."
                    settingKey="experimentalHeartbeats"
                />
            </Section>

            <Section title="Quests">
                {FormRow && (
                    <FormRow label="Run a scan now" subLabel="Fetch quests and continue automation immediately." onPress={() => runScanNow()} />
                )}
                {FormRow && (
                    <FormRow label="Refresh quest list" subLabel="Load the current quests and their progress." onPress={loadQuests} />
                )}
                {quests === null && FormText && <FormText>Tap "Refresh quest list" to see your quests.</FormText>}
                {Array.isArray(quests) && quests.length === 0 && FormText && <FormText>No quests found.</FormText>}
                {Array.isArray(quests) && quests.map(quest => (
                    FormRow
                        ? <FormRow key={quest.name + quest.detail} label={quest.name} subLabel={quest.detail} />
                        : FormText ? <FormText key={quest.name}>{quest.name}: {quest.detail}</FormText> : null
                ))}
            </Section>

            <Section title="About">
                {FormText && (
                    <FormText>
                        KornolQuest Mobile by Talya (GPL-3.0-or-later).
                        Stream quests are never automated: they need a real Go Live session. Automating quests can violate
                        Discord's Terms of Service, and Discord can pause quest access on accounts that complete quests
                        automatically. Use at your own risk.
                    </FormText>
                )}
            </Section>
        </>
    );
}
