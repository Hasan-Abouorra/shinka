import { addDays, weekdayOf, type LensId } from '@shinka/lenses';
import type { QuestRow } from './rows';

/**
 * Gruppen der Quest-Liste (ADR 0020). Wiederkehrende Quests stehen für sich, wie im Prototyp;
 * erledigte stehen am Ende. „Diese Woche“ reicht bis Sonntag, wie die ISO-Woche des Wochenrhythmus.
 */
export const GROUPS = [
  { id: 'overdue', title: 'Überfällig' },
  { id: 'today', title: 'Heute' },
  { id: 'week', title: 'Diese Woche' },
  { id: 'later', title: 'Später' },
  { id: 'someday', title: 'Ohne Termin' },
  { id: 'recurring', title: 'Wiederkehrend' },
  { id: 'done', title: 'Erledigt' },
] as const;

export type GroupId = (typeof GROUPS)[number]['id'];

export interface QuestGroup {
  readonly id: GroupId;
  readonly title: string;
  readonly quests: readonly QuestRow[];
}

/** Alle Bereiche oder eine Lens. */
export type LensFilter = 'all' | LensId;

export function isRecurring(quest: Pick<QuestRow, 'recurrence_rule'>): boolean {
  return quest.recurrence_rule !== null && quest.recurrence_rule !== '';
}

export function groupOf(quest: QuestRow, today: string): GroupId {
  if (quest.status === 'done') {
    return 'done';
  }
  if (isRecurring(quest)) {
    return 'recurring';
  }
  if (quest.due_on === null) {
    return 'someday';
  }
  if (quest.due_on < today) {
    return 'overdue';
  }
  if (quest.due_on === today) {
    return 'today';
  }
  const sunday = addDays(today, 6 - weekdayOf(today));
  return quest.due_on <= sunday ? 'week' : 'later';
}

/** Offene Quests nach Termin, dann Uhrzeit, Priorität und Titel; erledigte zuletzt geänderte zuerst. */
export function compareQuests(a: QuestRow, b: QuestRow): number {
  if (a.status === 'done' && b.status === 'done') {
    return (b.updated_at ?? '').localeCompare(a.updated_at ?? '');
  }
  return (
    (a.due_on ?? '9999').localeCompare(b.due_on ?? '9999') ||
    (a.due_at ?? '').localeCompare(b.due_at ?? '') ||
    b.priority - a.priority ||
    a.title.localeCompare(b.title, 'de')
  );
}

export function groupQuests(quests: readonly QuestRow[], today: string, filter: LensFilter = 'all'): QuestGroup[] {
  const visible = quests.filter((quest) => quest.status !== 'archived' && (filter === 'all' || quest.lens === filter));
  return GROUPS.map(({ id, title }) => ({
    id,
    title,
    quests: visible.filter((quest) => groupOf(quest, today) === id).sort(compareQuests),
  })).filter((group) => group.quests.length > 0);
}
