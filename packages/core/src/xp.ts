/**
 * XP und Stufen nach dem Konzept (Abschnitt Gamification & Progression).
 * XP werden nie gespeichert oder synchronisiert, sondern aus Ereignissen
 * berechnet. Deshalb können zwei Geräte offline Fortschritt sammeln, ohne sich
 * zu überschreiben, und doppelte Ereignisse zählen nicht doppelt.
 */
import { dedupeEvents, type AnyDomainEvent } from './events';
import { emptyStatTotals, STATS, type StatId } from './stats';

export const XP_RULES = {
  questBase: 10,
  /** Ab dieser Quest eines Tages halbiert sich die Basis. */
  reducedBaseFromQuestNumber: 8,
  effortXpPerBlock: 5,
  effortBlockMinutes: 15,
  /** Obergrenze für den Aufwandsbonus einer Quest. */
  effortXpCap: 40,
  stepCompleted: 20,
  setLogged: 5,
  cardReviewed: 2,
  /** Wiedererkennen fällt leichter als Abruf; halb so viel wie eine Bewertung (ADR 0026). */
  cardRecognized: 1,
  insightCaptured: 15,
} as const;

export function questXp(effortMinutes: number, questNumberOfDay: number): number {
  const base =
    questNumberOfDay >= XP_RULES.reducedBaseFromQuestNumber ? XP_RULES.questBase / 2 : XP_RULES.questBase;
  const blocks = Math.floor(Math.max(0, effortMinutes) / XP_RULES.effortBlockMinutes);
  const effort = Math.min(XP_RULES.effortXpCap, blocks * XP_RULES.effortXpPerBlock);
  return base + effort;
}

/** Summiert XP je Stat. Doppelte Ereignisse werden vorher entfernt. */
export function xpByStat(events: readonly AnyDomainEvent[]): Record<StatId, number> {
  const totals = emptyStatTotals();
  const questsPerDay = new Map<string, number>();

  for (const event of dedupeEvents(events).kept) {
    switch (event.type) {
      case 'quest.completed': {
        const number = (questsPerDay.get(event.localDay) ?? 0) + 1;
        questsPerDay.set(event.localDay, number);
        if (event.payload.stat !== null) {
          totals[event.payload.stat] += questXp(event.payload.effortMinutes, number);
        }
        break;
      }
      case 'dev.step_completed':
        totals.DEV += XP_RULES.stepCompleted;
        break;
      case 'fitness.set_logged':
        totals.FIT += XP_RULES.setLogged;
        break;
      case 'language.card_reviewed':
        totals.LNG += XP_RULES.cardReviewed;
        break;
      case 'language.card_recognized':
        totals.LNG += XP_RULES.cardRecognized;
        break;
      case 'knowledge.insight_captured':
        totals.KNW += XP_RULES.insightCaptured;
        break;
      case 'focus.session_completed':
        // Fokus-Sessions speisen die Personalisierung, bringen aber keine XP.
        break;
      case 'rhythm.rest_day_set':
        // Ein Rasttag zählt für den Wochenrhythmus, nicht als XP (ADR 0027).
        break;
      default:
        assertNever(event);
    }
  }
  return totals;
}

/** XP bis zur nächsten Stufe: 200 · (L + 1), linear statt exponentiell. */
export function xpForNextLevel(level: number): number {
  if (!Number.isInteger(level) || level < 1) {
    throw new RangeError(`Stufe muss eine ganze Zahl ab 1 sein: ${level}`);
  }
  return 200 * (level + 1);
}

export interface LevelProgress {
  /** Jede Stat beginnt auf Stufe 1. */
  readonly level: number;
  readonly xpIntoLevel: number;
  readonly xpForNext: number;
}

export function levelFromXp(totalXp: number): LevelProgress {
  if (!Number.isFinite(totalXp) || totalXp < 0) {
    throw new RangeError(`XP müssen eine Zahl ab 0 sein: ${totalXp}`);
  }
  let level = 1;
  let remaining = totalXp;
  while (remaining >= xpForNextLevel(level)) {
    remaining -= xpForNextLevel(level);
    level += 1;
  }
  return { level, xpIntoLevel: remaining, xpForNext: xpForNextLevel(level) };
}

/** Die Gesamtstufe ist die Summe der fünf Stat-Stufen. */
export function overallLevel(totals: Record<StatId, number>): number {
  return STATS.reduce((sum, stat) => sum + levelFromXp(totals[stat]).level, 0);
}

function assertNever(value: never): never {
  throw new Error(`Unbekannter Ereignistyp: ${JSON.stringify(value)}`);
}
