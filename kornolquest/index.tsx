/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// PORT: "@api/AudioPlayer" is Equicord only; the universal audio module in
// ./utils/audio provides playAudio on both clients.
import { playAudio } from "./utils/audio";
import { addServerListElement, removeServerListElement, ServerListRenderPosition } from "@api/ServerList";
import { PlainSettings, Settings } from "@api/Settings";
import { ErrorBoundary } from "@components/index";
import definePlugin, { type PluginAuthor, StartAt } from "@utils/types";
// PORT: plain Vencord's discord-types has no Quest types; they live in types/quest (copied from Equicord's discord-types).
import type { Quest, QuestUserStatus } from "./types/quest";
import { findComponentByCodeLazy, onceReady } from "@webpack";
// PORT: QuestStore is not exported from "@webpack/common" on plain Vencord; utils/questStore looks it up on both clients.
import { QuestStore } from "./utils/questStore";
import type { JSX } from "react";

import { disguiseHomeButton, QuestButton, showQuestButton } from "./components/questButton";
import { QuestTileContextMenu } from "./components/questTileContextMenu";
import { getCurrentUserId, getKornolQuestSettings } from "./settings/access";
import { disposeQuestAutomation, initializeQuestAutomation, processAutomaticQuests } from "./settings/automation";
import { resetQuestsToResume, startAutoFetchingQuests, stopAutoFetchingQuests } from "./settings/fetching";
import { validateIgnoredQuests } from "./settings/ignoredQuests";
import { showPendingKornolQuestNotice } from "./settings/notices";
import { rerenderQuests, useQuestRerender } from "./settings/rerender";
import { disposeRestartTracking, initializeRestartTracking, promptToRestartIfDirty, setRestartDirty } from "./settings/restartTracking";
import { settings } from "./settings/store";
import { getSettingsModalOpen, initialQuestDataFetched, setInitialQuestDataFetched, setSettingsModalOpen } from "./state";
import managedStyle from "./styles.css?managed";
import { canAutoCompleteQuest, getActiveAutoCompletes, getQuestAutoCompleteProgress, getQuestButtonProps, getQuestPanelSubtitleText, getQuestProcessingBatches, hasEnabledAutoCompleteQuestTypes, processQuestForAutoComplete, resumeInterruptedAutoCompletes, setHeartbeatStackTracePatchSucceeded, setVideoProgressStackTracePatchSucceeded, stopAllAutoCompletes, stopAutoCompletesForRunningGames, stopQuestAutoComplete } from "./utils/completion";
import { canOpenDevToolsWindow, fetchAndDispatchQuests, openDevToolsWindow, snakeToCamel } from "./utils/fetching";
import { hasQuestOptimisticProgress, normalizeQuestName } from "./utils/filtering";
import { notifyQuestCompletion, QL } from "./utils/logging";
import { startUpdateChecker, stopUpdateChecker } from "./utils/updater";
import { getQuestEmbedProgress, getQuestPanelOverride, getQuestPanelPercentComplete, shouldForceQuestPanelVisible, shouldRestoreExpiredQuest } from "./utils/questState";
import { appendHiddenQuestStatuses, getLastSortChoice, getQuestClaimDeadlineText, getQuestFilterMenuProps, getQuestTileClasses, getQuestTileStyle, kornolquestFilterGroup, resolveFilterChoices, setLastFilterChoices, setLastSortChoice, shouldPreloadQuestAssets, sortQuests, useQuestHomeVisibility } from "./utils/questTiles";
import { QUEST_PAGE } from "./utils/ui";

let isPluginStarted = false;
let activeAccountUserId: string | null = null;
let accountSessionGeneration = 0;
let didAttemptAutoCompleteResume = false;
const notifiedCompletedQuests = new Set<string>();
const optimisticProgressQuests = new Set<string>();
export const enabledOnStartup = PlainSettings.plugins.KornolQuest?.enabled;

function syncOptimisticProgressQuest(questId: string | undefined): boolean {
    if (!questId) {
        return false;
    }

    const quest = QuestStore.getQuest(questId);
    const hasOptimisticProgress = Boolean(quest?.userStatus) && hasQuestOptimisticProgress(quest!);
    const hadOptimisticProgress = optimisticProgressQuests.has(questId);

    if (hasOptimisticProgress === hadOptimisticProgress) {
        return false;
    }

    if (hasOptimisticProgress) {
        optimisticProgressQuests.add(questId);
    } else {
        optimisticProgressQuests.delete(questId);
    }

    return true;
}

export function createQuestEnrollmentGuard(): () => boolean {
    const userId = getCurrentUserId();
    const generation = accountSessionGeneration;

    return () => userId !== null && getCurrentUserId() === userId && accountSessionGeneration === generation;
}

function setOnQuestsPage(force?: boolean): void {
    getKornolQuestSettings().isOnQuestsPage = force ?? (window.location.pathname === QUEST_PAGE);
}

function startPerAccountTasks(source: string): void {
    const userId = getCurrentUserId();

    if (!isPluginStarted || getKornolQuestSettings().disableQuestsEverything || !userId || activeAccountUserId === userId) {
        return;
    }

    if (activeAccountUserId) {
        accountSessionGeneration++;
        stopPerAccountTasks("ACCOUNT_CHANGE");
    }

    setInitialQuestDataFetched(false);
    didAttemptAutoCompleteResume = false;
    const startedAt = Date.now();

    setOnQuestsPage();
    initializeQuestAutomation();
    startAutoFetchingQuests();
    fetchAndDispatchQuests();
    activeAccountUserId = userId;

    QL.info(`START_TASKS-${source.toUpperCase()}`, { startedAt });
}

function stopPerAccountTasks(source: string, preserveResume: boolean = true): void {
    const stoppedAt = Date.now();

    setOnQuestsPage();
    disposeQuestAutomation();
    stopAutoFetchingQuests();
    notifiedCompletedQuests.clear();
    optimisticProgressQuests.clear();
    stopAllAutoCompletes({ manual: false, preserveResume, terminalHeartbeat: true, userId: activeAccountUserId });
    activeAccountUserId = null;

    QL.info(`STOP_TASKS-${source.toUpperCase()}`, { stoppedAt });
}

function resumeAutoCompletesIfReady(): void {
    if (didAttemptAutoCompleteResume || !initialQuestDataFetched) {
        return;
    }

    didAttemptAutoCompleteResume = true;
    resumeInterruptedAutoCompletes();
}

const Button = findComponentByCodeLazy("BUTTON_LOADING_STARTED_LABEL)),");

function enrolledIncompleteButton(args: { quest: Quest, size: string; }): JSX.Element | null {
    const props = getQuestButtonProps({ quest: args.quest });

    if (!props) {
        return null;
    }

    return (
        <ErrorBoundary noop>
            <Button
                size={args.size}
                variant="secondary"
                disabled={false}
                fullWidth={true}
                {...props}
            />
        </ErrorBoundary>
    );
}

function wrapOrbsBalance(balance: String): JSX.Element {
    return (<span style={{ fontSize: "90%" }}>{balance}</span>);
}

// PORT: the plugin authors field lists Talya, author of the universal port
// and the settings redesign. The author object is inlined because
// EquicordDevs only exists in Equicord's "@utils/constants". Upstream
// authorship credit stays in the GPL copyright headers of every source file
// and in PORT_REPORT.md, as the license requires.
const Talya: PluginAuthor = {
    name: "Talya",
    id: 935942283214344302n
};

export default definePlugin({
    name: "KornolQuest",
    description: "Enhance Quest features, filter and automate Quests, disable annoyances, or completely remove Quests. Universal port for Vencord, Equicord and Vesktop.",
    tags: ["Appearance", "Customisation", "Privacy", "Utility"],
    authors: [Talya],
    // PORT: "AudioPlayerAPI" is an Equicord only plugin, so it cannot be a
    // hard dependency on Vencord; notification sounds use ./utils/audio
    // instead. "ServerListAPI" exists in both clients and stays.
    dependencies: ["ServerListAPI"],
    startAt: StartAt.Init, // Needed in order to beat Read All Messages to inserting above the server list.
    managedStyle,
    settings,

    appendHiddenQuestStatuses,
    canOpenDevToolsWindow,
    canAutoCompleteQuest,
    createQuestEnrollmentGuard,
    disguiseHomeButton,
    enrolledIncompleteButton,
    getActiveAutoCompletes,
    getQuestProcessingBatches,
    getLastSortChoice,
    getQuestAutoCompleteProgress,
    getQuestEmbedProgress,
    getQuestButtonProps,
    getQuestClaimDeadlineText,
    getQuestFilterMenuProps,
    getQuestPanelOverride,
    getQuestPanelPercentComplete,
    getQuestPanelSubtitleText,
    getQuestTileClasses,
    getQuestTileStyle,
    getSettingsModalOpen,
    hasEnabledAutoCompleteQuestTypes,
    normalizeQuestName,
    openDevToolsWindow,
    processQuestForAutoComplete,
    kornolquestFilterGroup,
    rerenderQuests,
    resolveFilterChoices,
    setHeartbeatStackTracePatchSucceeded,
    setLastFilterChoices,
    setLastSortChoice,
    setVideoProgressStackTracePatchSucceeded,
    shouldForceQuestPanelVisible,
    shouldPreloadQuestAssets,
    shouldRestoreExpiredQuest,
    sortQuests,
    stopQuestAutoComplete,
    useQuestHomeVisibility,
    useQuestRerender,
    wrapOrbsBalance,

    patches: [
        {
            // Prevent color picker modal and dummy Quest button context menu modal
            // from force scrolling back up to the top of the settings when closed.
            find: ",NodeFilter.SHOW_ELEMENT,{acceptNode:function(",
            replacement: {
                match: /\.focus\(\)/g,
                replace: ".focus({preventScroll:$self.getSettingsModalOpen()?!0:undefined})"
            }
        },
        {
            // Prevents the DMs Quests tab from counting as part of the
            // DM button highlight logic while the Quest button is visible.
            find: "GLOBAL_DISCOVERY),",
            predicate: () => !getKornolQuestSettings().disableQuestsEverything && showQuestButton(getKornolQuestSettings().questButtonDisplay, 1, true),
            replacement: {
                match: /(pathname:(\i)}.{0,400}?return )/,
                replace: "$1$self.disguiseHomeButton($2)?false:"
            }
        },
        {
            // Hides the Quest icon on members list nameplates.
            find: '("ActivityStatus"),',
            predicate: () => getKornolQuestSettings().disableQuestsEverything || getKornolQuestSettings().disableMembersListPromo,
            replacement: {
                match: /,hasQuest:(?=\i=!1)/,
                replace: ",kornolquestInvalid1:"
            }
        },
        {
            // Hides the Friends List "Active Now" promotion.
            find: "`application-stream-",
            predicate: () => getKornolQuestSettings().disableQuestsEverything || getKornolQuestSettings().disableFriendsListPromo,
            replacement: [
                {
                    match: /(?<=let{party:\i,onChannelContextMenu:\i,)quest:(\i)/,
                    replace: "kornolquestInvalid2:$1=null"
                }
            ]
        },
        {
            // Hides Quests tab in the DMs tab list.
            find: '.QUEST_HOME)},"quests")',
            predicate: () => getKornolQuestSettings().disableQuestsEverything,
            replacement: [
                {
                    match: /(?<="family-center"\)(?:&&undefined)?:null,)/,
                    replace: "null&&"
                }
            ]
        },
        {
            // Hides the Quest & Orbs badges on user profiles.
            find: ".VIDEO_TILE_BACKGROUND]:12",
            group: true,
            predicate: () => !getKornolQuestSettings().disableQuestsEverything && getKornolQuestSettings().disableOrbsAndQuestsBadges,
            replacement: [
                {
                    match: /(,{badges:\i)(?=,overflowCount:\i,displayProfile:\i)/,
                    replace: '$1.filter(badge=>!["quest_completed","orb_profile_badge"].includes(badge.id))',
                }
            ]
        },
        {
            // Overrides the account panel Quest popup and progress display.
            find: "collapsed-with-rewards\":\"collapsed-without-rewards",
            replacement: {
                match: /(?<=function\(\)\{)(let (\i)=\(0,\i\.\i\)\(\),\i=\(0,\i\.\i\)\(.{0,55}?\);)(?=switch\(\2\.type\)\{case (\i\.\i\.QUEST):)/,
                replace: "void $self.useQuestRerender();$1$2=$self.getQuestPanelOverride($2,$3);if(null==$2)return null;"
            }
        },
        {
            // Prevents fetching Quests.
            find: 'type:"QUESTS_FETCH_CURRENT_QUESTS_BEGIN"',
            group: true,
            predicate: () => getKornolQuestSettings().disableQuestsEverything,
            replacement: [
                {
                    // QUESTS_FETCH_CURRENT_QUESTS_BEGIN
                    match: /(?<=if\(\i.\i.isFetchingCurrentQuests)/,
                    replace: "||true"
                },
                {
                    // QUESTS_FETCH_QUEST_TO_DELIVER_BEGIN
                    match: /(?=let [^;]+\.recordQuestRequestAttempt\()/,
                    replace: "return;"
                }
            ]
        },
        {
            // Fixes the progress tracking for Quests.
            find: ",{progressTextAnimation:",
            predicate: () => !getKornolQuestSettings().disableQuestsEverything,
            replacement: {
                match: /(let{percentComplete:[^}]+}=)(\i)/,
                replace: "const kornolquestProgress=$self.getQuestPanelPercentComplete({...$2,quest:$2.children?.props?.quest});$1Object.assign({},$2,kornolquestProgress??{})"
            }
        },
        {
            // Overrides the title and subtitle to provide more useful information for Quests being completed.
            find: '"progress-title"',
            predicate: () => !getKornolQuestSettings().disableQuestsEverything,
            replacement: {
                match: /(?<={quest:(\i).{0,250}?return.{0,150}?,percentComplete:\i.{0,280}?"progress-title",children.{0,115}?children:)(\i.{0,50}"progress-subtitle",isTextTransition:!0,children.{0,115}?children:)/,
                replace: "$self.normalizeQuestName($1)??$2$self.getQuestPanelSubtitleText($1)??"
            }
        },
        {
            // Formats the Orbs balance in the default balance counter on the Quests page with locale string formatting.
            find: '("BalanceCounter")',
            predicate: () => !getKornolQuestSettings().disableQuestsEverything,
            replacement: [
                {
                    match: /(`\${(\i).toFixed\(0\)}`.length)/,
                    replace: "$1+($2>=1e6?0.8:$2>=1e3?0.4:0)"
                },
                {
                    match: /(?<=children:\i.to\(\i=>`\${\i).toFixed\(0\)/,
                    replace: ".toLocaleString(undefined,{maximumFractionDigits:0})"
                }
            ]
        },
        {
            // Formats the Orbs balance in the balance popout on the Quests page with locale string formatting.
            find: 'location:"BalanceWidgetMenu"',
            predicate: () => !getKornolQuestSettings().disableQuestsEverything,
            replacement: [
                {
                    match: /(?<=children:)(\i\?\?0)/,
                    replace: "$self.wrapOrbsBalance(($1).toLocaleString(undefined,{maximumFractionDigits:0}))"
                }
            ]
        },
        {
            // Guards enrollment results across account changes and exposes native errors.
            find: 'type:"QUESTS_ENROLL_BEGIN",',
            group: true,
            predicate: () => !getKornolQuestSettings().disableQuestsEverything,
            replacement: [
                {
                    match: /\i\.\i\.dispatch\(\{type:"QUESTS_ENROLL_BEGIN",questId:\i\}\);/,
                    replace: "const kornolquestEnrollmentIsCurrent=$self.createQuestEnrollmentGuard();$&"
                },
                {
                    match: /(?=return \i\.\i\.dispatch\(\{type:"QUESTS_ENROLL_SUCCESS",)/,
                    replace: 'if(!kornolquestEnrollmentIsCurrent())return{type:"cancelled"};'
                },
                {
                    match: /catch\{(return \i\.\i\.dispatch\(\{type:"QUESTS_ENROLL_FAILURE",questId:\i\}\),\{type:"unknown_error")/,
                    replace: 'catch(error){if(!kornolquestEnrollmentIsCurrent())return{type:"cancelled"};$1,error'
                }
            ]
        },
        {
            // Removes stack traces from Quest auto-complete network actions and marks both patches as healthy.
            find: "NetworkActionNames.QUEST_VIDEO_PROGRESS,",
            group: true,
            predicate: () => !getKornolQuestSettings().disableQuestsEverything && hasEnabledAutoCompleteQuestTypes(),
            replacement: [
                {
                    match: /(async function \i\(\i,\i\)\{await \i\.\i\.post\(\{url:\i\.\i\.QUESTS_VIDEO_PROGRESS.{0,250}?stack_trace:)Error\(\)\.stack\?\?""/,
                    replace: '$self.setVideoProgressStackTracePatchSucceeded();$1""'
                },
                {
                    match: /(async function \i\(\i\)\{let\{questId:\i,streamKey:\i.{0,450}?stack_trace:)Error\(\)\.stack\?\?""/,
                    replace: '$self.setHeartbeatStackTracePatchSucceeded();$1""'
                }
            ]
        },
        {
            // Prevents video quests from pausing on lost focus or visibility.
            find: "trackQuestVideoFocusChange:",
            predicate: () => !getKornolQuestSettings().disableQuestsEverything && getKornolQuestSettings().preventVideoQuestsPausing,
            replacement: {
                match: /(?<=pauseOnLostVisibility:)!\i/,
                replace: "false",
            }
        },
        {
            find: "removeExpiredQuests:!0",
            group: true,
            predicate: () => !getKornolQuestSettings().disableQuestsEverything,
            replacement: [
                {
                    match: /(?<=,{questHomeHero:(\i),isLoading:(\i),confirmedEmpty:(\i)}=.{0,300}?ORBS_BALANCE_MENU}\)},\[\]\);)/,
                    replace: "const kornolquestVisibility=$self.useQuestHomeVisibility($1,$2,$3);({questHomeHero:$1,isLoading:$2,confirmedEmpty:$3}=kornolquestVisibility);"
                },
                {
                    match: /(?<=banner:\i===\i.\i.ALL&&!\i&&)/,
                    replace: "!kornolquestVisibility.hideBanner&&"
                },
                {
                    // Share the temporary checkbox with the All Quests list.
                    match: /(?<=\{ref:\i,GridComponent:\i\?\i:\i)(?=\}\),!\i&&)/,
                    replace: ",kornolquestVisibility"
                },
                {
                    // Render the KornolQuest group through Discord's checkbox list.
                    match: /(\i)(\.map\(\(\i,\i\)=>\{let \i=\i\.options\.map\((\i)=>\(\{label:)/,
                    replace: "[...$1,$self.kornolquestFilterGroup]$2$3.label??"
                },
                {
                    match: /(?<=,)\{onChange:(\i),selectedFilters:(\i)\}/,
                    replace: "$self.getQuestFilterMenuProps($2,$1,kornolquestVisibility)"
                },
                {
                    // Clear the temporary checkbox when the empty-state Clear Filters button is clicked, without clearing it during hero scrollToQuest.
                    match: /(?<=,onClearFilters:)(\i)(?=\}\))/,
                    replace: "()=>{kornolquestVisibility.setShowHiddenQuests(false);$1();}"
                },
                {
                    // Subscribes the Quest page sort/filter state to KornolQuest rerenders.
                    match: /\{(GridComponent:\i=\i,ref:\i,\.\.\.\i\}=\i,\i=\i\.useRef\(null\),)/,
                    replace: "{kornolquestVisibility,$1questRerenderTrigger=$self.useQuestRerender(),"
                },
                {
                    // Set the initial sort method.
                    match: /(?<=\?\?)(\i\.\i\.SUGGESTED)/,
                    replace: "$self.getLastSortChoice()??$1"
                },
                {
                    // Stabilize selected filters across URL and remembered sources and update sort/filter memory when they change.
                    match: /(useMemo\(\(\)=>)(.{0,180}?get\(\i\)\))\?\?(\i),\[(\i)\]\),(\i=\i\.useCallback\((\i)=>{)(.{0,60}?useCallback\((\i)=>{)/,
                    replace: "$1$self.resolveFilterChoices($2,$3),[$4,questRerenderTrigger]),$5$self.setLastSortChoice($6);$7$self.setLastFilterChoices($8);$self.rerenderQuests();"
                },
                {
                    // Update the last used sort and filter choices when the toggle setting for either is changed.
                    match: /\{(sortMethod:(\i),filters:(\i),removeExpiredQuests:!0\}\),\[\2,\3)/,
                    replace: "$self.setLastSortChoice($2),$self.setLastFilterChoices($3),{showHiddenQuests:kornolquestVisibility.showHiddenQuests,$1,kornolquestVisibility.showHiddenQuests"
                }
            ]
        },
        {
            find: "config.taskConfigV2.tasks).length)return",
            group: true,
            predicate: () => !getKornolQuestSettings().disableQuestsEverything && hasEnabledAutoCompleteQuestTypes(),
            replacement: [
                {
                    // Overwrite button props for UNENROLLED Quests.
                    match: /(?<=,text:\i,icon:\i,iconPosition:\i,fullWidth:!0)(?=,"aria-disabled":\i\|\|void 0)/,
                    replace: ",...($self.getQuestButtonProps(arguments[0])??{})"
                },
                {
                    // Overwrite button props for ENROLLED/INCOMPLETE Quests.
                    match: /(case \i\.\i\.(?:ENROLLED|INCOMPLETE):return)(?=\(0,\i\.jsx\)\(\i,\{quest:(\i),taskType:\i(?:\.type)?,size:(\i),)/g,
                    replace: "$1 $self.enrolledIncompleteButton({quest:$2,size:$3})||"
                }
            ]
        },
        {
            // Overwrite button props for Quest bar.
            find: "collapsed-with-rewards\":\"collapsed-without-rewards",
            predicate: () => !getKornolQuestSettings().disableQuestsEverything && hasEnabledAutoCompleteQuestTypes(),
            replacement: {
                match: /(?<=SELECT&&!\i&&!\i,(\i)=null;)(return )(\i\?\i=\(0,\i.\i\)\(\i,{quest:(\i))/,
                replace: "const kornolquestButton=$self.enrolledIncompleteButton({quest:$4,size:\"sm\"});$2kornolquestButton?$1=kornolquestButton:$3"
            }
        },
        {
            // Keeps KornolQuest completion progress visible when Discord marks the native Quest bar dismissed.
            find: "handleGameSheetOpened:",
            predicate: () => !getKornolQuestSettings().disableQuestsEverything && !getKornolQuestSettings().disableAccountPanelQuestProgress,
            replacement: {
                match: /(?<=isLoading:\i}=\(0,\i\.\i\)\(\),\i=\i\.useContext\(\i\.\i\),\i=\i\|\|\i&&)(\i)/,
                replace: "($1||$self.shouldForceQuestPanelVisible(arguments[0].quest))"
            }
        },
        {
            find: "questNameHeadingId",
            group: true,
            predicate: () => !getKornolQuestSettings().disableQuestsEverything,
            replacement: [
                {
                    // Prefer the auto-complete CTA over the console platform selector.
                    match: /(\i===\i\.\i\.ENROLLED&&)(?=\(0,\i\.\i\)\((\i)\))/,
                    replace: "$1!$self.canAutoCompleteQuest($2)&&"
                },
                {
                    // Prefer the auto-complete CTA over the desktop-only external-link row.
                    match: /(\(\i===\i\.\i\.ENROLLED\|\|\i===\i\.\i\.INCOMPLETE\)&&)(?=\(0,\i\.\i\)\((\i)\))/,
                    replace: "$1!$self.canAutoCompleteQuest($2)&&"
                },
                {
                    // Let completed/claimed Quests with CTAs use the generalized CTA row.
                    match: /(\(\i===\i\.\i\.COMPLETED\|\|\i===\i\.\i\.CLAIMED\)&&)(?=\(0,\i\.\i\)\((\i)\))/,
                    replace: "$1!$2.config.ctaConfig&&"
                },
                {
                    // Always expose the external CTA when the Quest has one configured.
                    match: /(?<=wrap:!1,children:\[)(\i)(?=&&\(0,\i\.jsx\)\(\i,\{quest:(\i))/,
                    replace: "($2.config.ctaConfig||$1)"
                }
            ]
        },
        {
            find: ".GameProfileSources.QuestEmbed,",
            group: true,
            predicate: () => !getKornolQuestSettings().disableQuestsEverything,
            replacement: [
                {
                    // Subscribes each Quest message embed to KornolQuest's manual rerender trigger.
                    match: /(?<=function \i\(\i\){)(?=let\{quest:\i,location:\i,questContentPosition:\i,sourceQuestContent:)/,
                    replace: "void $self.useQuestRerender();"
                },
                {
                    // Overrides the progress tracking for Quest embeds.
                    match: /(?<=\{completedRatio:\i,completedRatioDisplay:\i\}=)(\(0,\i\.\i\)\((\i)\))/,
                    replace: "Object.assign({},$1,$self.getQuestEmbedProgress($2)??{})"
                },
                {
                    // Adds KornolQuest tile classes and inline CSS variables.
                    match: /(?<=className:)(\i\(\)\(\i.\i,\i.\i\)(?=,onMouseEnter:\i))/,
                    replace: "$self.getQuestTileClasses($1,arguments[0].quest),style:$self.getQuestTileStyle(arguments[0].quest)"
                }
            ]
        },
        {
            // Show the reward claim deadline on completed, unclaimed Quest Home cards.
            find: "questNameHeadingId",
            group: true,
            predicate: () => !getKornolQuestSettings().disableQuestsEverything,
            replacement: [
                {
                    match: /(?=let{quest:\i,isHovering)/,
                    replace: "let kornolquestClaimDeadline=$self.getQuestClaimDeadlineText(arguments[0].quest);"
                },
                {
                    match: /(?<=gamePublisher}\)\]}\),)(\i)(.{0,80}?children:)(?=\i\.intl\.format\(\i\.\i#{intl::QUESTS_TILE_BANNER_ENDS_DATE})/,
                    replace: "($1&&kornolquestClaimDeadline==null)$2kornolquestClaimDeadline??"
                }
            ]
        },
        {
            find: "questNameHeadingId",
            group: true,
            predicate: () => !getKornolQuestSettings().disableQuestsEverything,
            replacement: [
                {
                    // Subscribes each Quest tile to KornolQuest's manual rerender trigger.
                    match: /(?=return\(0,\i\.\i\)\(\i\.\i\.Provider,\{value:)/,
                    replace: "void $self.useQuestRerender();"
                },
                {
                    // Adds KornolQuest tile classes and inline CSS variables.
                    match: /(?<=className:)(\i\(\)\(\i\.\i,\i,.{1,40}?\))(?=,onMouseEnter)/,
                    replace: "$self.getQuestTileClasses($1,arguments[0].quest),style:$self.getQuestTileStyle(arguments[0].quest)"
                },
                {
                    // Skips the reward placeholder when assets are preloaded.
                    match: /(?<=showPlaceholder:)(!\i)(?=,width)/g,
                    replace: "$self.shouldPreloadQuestAssets()?!1:$1"
                },
                {
                    // Disables lazy loading for Quest art when preloading is enabled.
                    match: /(?<=onLoadComplete:\i,lazyLoad:)!0/g,
                    replace: "$self.shouldPreloadQuestAssets()?!1:!0"
                },
                {
                    // Treats the banner & reward content as visible so it loads immediately when preloading.
                    match: /(?<=isVisibleInViewport:)(\i)(?=,sourceQuestContent:\i\}\))/g,
                    replace: "$self.shouldPreloadQuestAssets()?true:$1"
                }
            ]
        },
        {
            // Adds the KornolQuest sort option to Discord's Quest sort enum.
            find: "EXPIRING_SOON=\"expiring_soon\"",
            predicate: () => !getKornolQuestSettings().disableQuestsEverything,
            replacement: {
                match: /(?<=\(\((\i)=\{\}\))(?=\.SUGGESTED="suggested",)/,
                replace: ".KORNOLQUEST=\"kornolquest\",$1"
            }
        },
        {
            // Labels the injected KornolQuest sort option in the dropdown.
            find: "has no rewards configured`",
            predicate: () => !getKornolQuestSettings().disableQuestsEverything,
            replacement: {
                match: /(?=case (\i\.\i)\.SUGGESTED)/,
                replace: "case $1.KORNOLQUEST:return\"KornolQuest\";"
            },
        },
        {
            find: "CLAIMED=\"claimed\",",
            group: true,
            predicate: () => !getKornolQuestSettings().disableQuestsEverything,
            replacement: [
                {
                    // Applies KornolQuest filtering and sorting before Discord's Quest list hooks.
                    match: /,(\i)=new Map\((\i)\.map/,
                    replace: ";const questRerenderTrigger=$self.useQuestRerender();const kornolquestSorted=$self.sortQuests($2,arguments[1]??{});const kornolquestListChanged=kornolquestSorted!==$2;$2=kornolquestSorted;let $1=new Map($2.map"
                },
                {
                    // Restore expired Quests hidden by the Expired status filter when Show Hidden Quests is checked.
                    match: /(\i)\.removeExpiredQuests&&.{0,60}?\((\i)\.userStatus\)/,
                    replace: "$&&&!($1.showHiddenQuests&&$self.shouldRestoreExpiredQuest($2))"
                },
                {
                    // Keep restored status groups below the selected sort's visible results.
                    match: /(?<=return\{quests:)(\i)(?=,excludedQuests:\i,isFetchingCurrentQuests:)/,
                    replace: "arguments[1]?.showHiddenQuests?$self.appendHiddenQuestStatuses($1):$1"
                },
                {
                    // Bypasses Discord's memo cache when KornolQuest changes the list.
                    match: /(?<=if\()(?=\i\.current\.length>0&&\i\.current===)/,
                    replace: "!kornolquestListChanged&&"
                },
                {
                    // Bypasses the claimed Quest cache when KornolQuest changes the list.
                    match: /(?<=if\()(?=\i\.current\.length>0&&\i\.current\.length===)/,
                    replace: "!kornolquestListChanged&&"
                },
                {
                    // If we already applied KornolQuest's sort, skip further sorting.
                    match: /(?<=\{sortMethod:(\i).{0,800}?return )((\i).sort)/,
                    replace: "$1===\"kornolquest\"?$3:$2"
                },
                {
                    // Recomputes Discord's Quest list memo when KornolQuest settings or rerenders change.
                    match: /(?=]\)\),\i=\(\i=\i.useMemo\(\(\)=>\i.filter)/,
                    replace: ",questRerenderTrigger,kornolquestSorted"
                }
            ]
        },
        {
            // Sorts the "Claimed Quests" tabs.
            find: ".ALL)}):(",
            group: true,
            predicate: () => !getKornolQuestSettings().disableQuestsEverything,
            replacement: [
                {
                    match: /(return \i&&0===\i.length.{0,150}?children:)\[\.\.\.(\i).{0,100}?claimedAt\?\?""\)\)/,
                    replace: "const kornolquestSorted=$self.sortQuests($2);$1kornolquestSorted"
                },
            ]
        },
        {
            // Allow non-shareable Quests to embed in chat and to have
            // their share URLs copyable from the embed context menu.
            find: ".sharePolicy!==",
            group: true,
            predicate: () => !getKornolQuestSettings().disableQuestsEverything,
            replacement: {
                match: /(?<=return )(?=\i.sharePolicy!==\i.\i.NOT_SHAREABLE)/,
                replace: "true||"
            }
        },
    ],

    flux: {
        CHANNEL_SELECT() { setOnQuestsPage(); },

        QUESTS_FETCH_CURRENT_QUESTS_SUCCESS(data: { quests: Quest[]; }): void {
            setInitialQuestDataFetched(true);
            QL.log("QUESTS_FETCH_CURRENT_QUESTS_SUCCESS", data);
            optimisticProgressQuests.clear();

            for (const quest of QuestStore.quests.values()) {
                if (quest.userStatus && hasQuestOptimisticProgress(quest)) {
                    optimisticProgressQuests.add(quest.id);
                }
            }

            validateIgnoredQuests(data.quests);
            resumeAutoCompletesIfReady();
            processAutomaticQuests(data.quests);
        },

        QUESTS_ENROLL_SUCCESS(data: any): void {
            QL.log("QUESTS_ENROLL_SUCCESS", data);
            syncOptimisticProgressQuest(data?.enrolledQuestUserStatus?.questId);
            validateIgnoredQuests();
        },

        QUESTS_CLAIM_REWARD_SUCCESS(data: any): void {
            QL.log("QUESTS_CLAIM_REWARD_SUCCESS", data);
            validateIgnoredQuests();
        },

        QUESTS_SEND_HEARTBEAT_SUCCESS(data: any): void {
            QL.log("QUESTS_SEND_HEARTBEAT_SUCCESS", data);
            validateIgnoredQuests();
        },

        QUESTS_UPDATE_OPTIMISTIC_PROGRESS(data: { questId?: string; }): void {
            if (syncOptimisticProgressQuest(data?.questId)) {
                QL.log("QUESTS_UPDATE_OPTIMISTIC_PROGRESS", data);
                validateIgnoredQuests();
            }
        },

        QUESTS_RESET_OPTIMISTIC_PROGRESS(data: { questId?: string; }): void {
            QL.log("QUESTS_RESET_OPTIMISTIC_PROGRESS", data);

            if (data?.questId) {
                optimisticProgressQuests.delete(data.questId);
            }

            validateIgnoredQuests();
        },

        QUESTS_USER_STATUS_UPDATE(data: any): void {
            QL.log("QUESTS_USER_STATUS_UPDATE", data);

            const userStatus = snakeToCamel(data).userStatus as QuestUserStatus | undefined;
            const claimedAt = !!userStatus?.claimedAt;
            const completedRecently = userStatus?.completedAt
                ? Date.now() - new Date(userStatus.completedAt).getTime() <= 5000
                : false;

            syncOptimisticProgressQuest(userStatus?.questId);
            validateIgnoredQuests();

            if (completedRecently && !claimedAt && !notifiedCompletedQuests.has(userStatus!.questId)) {
                const kornolquestSettings = getKornolQuestSettings();
                const completedQuest = QuestStore.getQuest(userStatus!.questId);

                if (!completedQuest) {
                    return;
                }

                notifiedCompletedQuests.add(userStatus!.questId);

                if (kornolquestSettings.notifyOnQuestComplete) {
                    notifyQuestCompletion(completedQuest);
                }

                if (kornolquestSettings.questCompletedAlertSound) {
                    playAudio(
                        kornolquestSettings.questCompletedAlertSound,
                        { volume: Math.max(0, Math.min(100, kornolquestSettings.questCompletedAlertVolume)) }
                    );
                }
            }
        },

        USER_SETTINGS_MODAL_OPEN(): void {
            setSettingsModalOpen(true);
        },

        USER_SETTINGS_MODAL_CLOSE(): void {
            setSettingsModalOpen(false);
            promptToRestartIfDirty();
        },

        CONNECTION_OPEN(): void {
            startPerAccountTasks("CONNECTION_OPEN");
        },

        async CURRENT_USER_UPDATE(): Promise<void> {
            await onceReady;
            startPerAccountTasks("CURRENT_USER_UPDATE");
        },

        LOGIN_SUCCESS(): void {
            startPerAccountTasks("LOGIN_SUCCESS");
        },

        LOGOUT(): void {
            accountSessionGeneration++;
            setInitialQuestDataFetched(false);
            stopPerAccountTasks("LOGOUT");
        },

        RUNNING_GAMES_CHANGE(data: { games: { id: string; }[]; }): void {
            stopAutoCompletesForRunningGames(data.games.map(game => game.id));
        }
    },

    contextMenus: {
        "quests-entry": QuestTileContextMenu,
    },

    renderKornolQuestButton: ErrorBoundary.wrap(QuestButton, { noop: true }),

    start() {
        isPluginStarted = true;

        if (!enabledOnStartup && PlainSettings.plugins.KornolQuest?.enabled) {
            setRestartDirty(true);
        }

        initializeRestartTracking(settings);
        startUpdateChecker();

        if (enabledOnStartup) {
            addServerListElement(ServerListRenderPosition.Above, this.renderKornolQuestButton);
        }

        onceReady.then(() => {
            if (!isPluginStarted) {
                return;
            }

            showPendingKornolQuestNotice();

            if (!getKornolQuestSettings().disableQuestsEverything) {
                startPerAccountTasks("PLUGIN_START");
            } else {
                removeServerListElement(ServerListRenderPosition.Above, this.renderKornolQuestButton);
            }
        });
    },

    stop() {
        isPluginStarted = false;

        const pluginEnabled = Settings.plugins.KornolQuest?.enabled;
        const userId = activeAccountUserId ?? getCurrentUserId();

        disposeRestartTracking();
        stopUpdateChecker();
        removeServerListElement(ServerListRenderPosition.Above, this.renderKornolQuestButton);
        stopPerAccountTasks("PLUGIN_STOP", pluginEnabled);

        if (!pluginEnabled && userId) {
            resetQuestsToResume(undefined, userId);
        }
    }
});
