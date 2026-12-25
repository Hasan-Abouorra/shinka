import type { LensId } from '@shinka/lenses';
import { exerciseKey } from '@shinka/lenses';
import {
  campaignProgress,
  cardLine,
  isDone,
  lensOfCampaign,
  missionsOf,
  progressLine,
  ratioOf,
  statOf,
  type CampaignRow,
  type MissionCount,
  type MissionRow,
  type Progress,
} from './data';
import { goalFits, goalOf, goalState, type CampaignGoal, type GoalFacts, type GoalState } from './goals';

/** Was Karte und Screen einer Kampagne zeigen: mit Ziel dessen Stand, sonst der aus den Quests (ADR 0038, Punkt 2). */
export interface CampaignSummary {
  readonly lens: LensId;
  /** Das Ziel, wenn es zum Bereich passt (Punkt 3); sonst `null`. */
  readonly goal: CampaignGoal | null;
  readonly goalState: GoalState | null;
  readonly progress: Progress;
  readonly ratio: number;
  readonly reached: boolean;
  readonly done: boolean;
  /** Zeile der Karte, etwa „Bestleistung 82,5 kg“, „Ziel erreicht · 760 von 760 Wörtern“ oder „Abgeschlossen“. */
  readonly cardLine: string;
  /** Fortschritt in Worten für den Screen der Kampagne. */
  readonly progressLine: string;
}

export function summarize(
  campaign: CampaignRow,
  missions: readonly MissionRow[],
  counts: ReadonlyMap<string, MissionCount>,
  facts: GoalFacts,
): CampaignSummary {
  const progress = campaignProgress(missionsOf(campaign.id, missions), counts);
  const stored = goalOf(campaign.goal ?? null);
  const goal = stored !== null && goalFits(stored, statOf(campaign.stat)) ? stored : null;
  const state = goal === null ? null : goalState(goal, facts);
  const done = isDone(campaign);
  const reached = state?.reached ?? false;
  const measured = state === null ? cardLine(progress) : reached ? `Ziel erreicht · ${state.line}` : state.line;
  return {
    lens: lensOfCampaign(campaign),
    goal,
    goalState: state,
    progress,
    ratio: state === null ? ratioOf(progress) : state.ratio,
    reached,
    done,
    cardLine: done ? `Abgeschlossen · ${measured}` : measured,
    progressLine: state === null ? progressLine(progress) : state.line,
  };
}

/**
 * Aktive Fitness-Kampagnen mit einem Ziel zu einer dieser Übungen, für den Abschnitt in der Fitness-Lens (Punkt 6).
 * Die Übung zählt nach ihrem Namen wie „Letztes Mal“.
 */
export function campaignsForExercises(
  campaigns: readonly CampaignRow[],
  exercises: readonly string[],
): { readonly campaign: CampaignRow; readonly goal: Extract<CampaignGoal, { kind: 'weight' | 'reps' }> }[] {
  const keys = new Set(exercises.map(exerciseKey));
  const result: { campaign: CampaignRow; goal: Extract<CampaignGoal, { kind: 'weight' | 'reps' }> }[] = [];
  for (const campaign of campaigns) {
    const goal = goalOf(campaign.goal ?? null);
    if (isDone(campaign) || goal === null || !goalFits(goal, statOf(campaign.stat))) {
      continue;
    }
    if ((goal.kind === 'weight' || goal.kind === 'reps') && keys.has(exerciseKey(goal.exercise))) {
      result.push({ campaign, goal });
    }
  }
  return result;
}
