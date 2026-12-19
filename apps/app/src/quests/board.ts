import { localDayOf } from '@shinka/core';
import { addDays, BOARD_STATUSES, isBoardStatus, type BoardStatus } from '@shinka/lenses';
import { compareQuests, isRecurring, type LensFilter } from './groups';
import type { QuestRow } from './rows';

/** Spalten des Boards (E17, ADR 0021): Backlog ist `open`, Fertig ist `done`. */
export const BOARD_TITLES: Readonly<Record<BoardStatus, string>> = {
  open: 'Backlog',
  active: 'Aktiv',
  review: 'Review',
  done: 'Fertig',
};

/** „Fertig“ zeigt, was in den letzten sieben Tagen erledigt wurde; Älteres steht in der Liste. */
export const DONE_DAYS = 7;

export interface BoardColumn {
  readonly status: BoardStatus;
  readonly title: string;
  readonly quests: readonly QuestRow[];
}

/**
 * Wiederkehrende Quests stehen wie im Prototyp nur in der Liste: Jeder Termin wird abgehakt, sie
 * wandern nicht durch Spalten. Archivierte stehen nirgends.
 */
export function onBoard(quest: QuestRow): boolean {
  return !isRecurring(quest) && isBoardStatus(quest.status);
}

/**
 * Tag eines Zeitpunkts aus der Datenbank in einer Zone. PowerSync liefert ISO 8601, oft mit sechs
 * Nachkommastellen; nicht jede JavaScript-Umgebung liest mehr als drei.
 */
export function dayOfInstant(value: string | null, timeZone: string): string | null {
  if (value === null || value === '') {
    return null;
  }
  const normalized = value.trim().replace(' ', 'T').replace(/(\.\d{3})\d+/, '$1');
  const withZone = /(?:Z|[+-]\d{2}(?::?\d{2})?)$/.test(normalized) ? normalized : `${normalized}Z`;
  try {
    return localDayOf(withZone, timeZone);
  } catch {
    return null;
  }
}

/** Ob eine erledigte Quest in den letzten sieben Tagen erledigt oder danach geändert wurde. */
export function recentlyDone(quest: QuestRow, today: string, timeZone: string): boolean {
  const day = dayOfInstant(quest.updated_at, timeZone);
  return day !== null && day >= addDays(today, -(DONE_DAYS - 1));
}

export function boardColumns(quests: readonly QuestRow[], today: string, timeZone: string, filter: LensFilter = 'all'): BoardColumn[] {
  const visible = quests.filter((quest) => onBoard(quest) && (filter === 'all' || quest.lens === filter));
  return BOARD_STATUSES.map((status) => ({
    status,
    title: BOARD_TITLES[status],
    quests: visible
      .filter((quest) => quest.status === status && (status !== 'done' || recentlyDone(quest, today, timeZone)))
      .sort(compareQuests),
  }));
}
