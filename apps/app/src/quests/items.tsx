import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { useProfile } from '../account/profile';
import { languageIdOfQuest } from '../languages/data';
import { useLanguageProgress } from '../languages/hooks';
import { KNOWLEDGE_PROGRESS, knowledgeCountsOf } from '../lenses/knowledge/data';
import { useRows } from '../sync/hooks';
import type { SyncClient } from '../sync/sync-client';
import { DEV_PROGRESS, FITNESS_PROGRESS, ITEM_COUNTS, VISIBLE_QUESTS, type ItemCount, type QuestRow } from './rows';
import { useToday } from './today';

export interface QuestItems {
  /** Elemente je Quest oder ihre fertige Zeile, wie Liste, Board und Home sie zeigen. */
  readonly byQuest: ReadonlyMap<string, ItemCount>;
  /** Die täglichen Quests der Sprachen; sie haken sich selbst ab (ADR 0024). */
  readonly dailyQuestIds: ReadonlySet<string>;
}

/**
 * Fortschritt je Quest aus allen Lenses: Schritte, Sätze der laufenden Einheit, Dev-Schritte und Bugs,
 * Teilfragen und Quellen, bei Sprachen die Zeile „18 fällig · 5 neu“.
 */
function useQuestItems(client: SyncClient, quests: readonly QuestRow[], today: string, timeZone: string): QuestItems {
  const counts = useRows<ItemCount>(client.database, ITEM_COUNTS);
  const fitness = useRows<ItemCount>(client.database, FITNESS_PROGRESS, [today]);
  const dev = useRows<ItemCount>(client.database, DEV_PROGRESS);
  const knowledgeRows = useRows<{ quest_id: string; kind: string; done: number | null; payload: string | null }>(client.database, KNOWLEDGE_PROGRESS);
  const knowledge = useMemo(() => knowledgeCountsOf(knowledgeRows), [knowledgeRows]);
  const languages = useLanguageProgress(client, timeZone);
  const byQuest = useMemo(() => {
    const result = new Map([...counts, ...fitness, ...dev, ...knowledge].map((count) => [count.quest_id, count]));
    for (const quest of quests) {
      const languageId = languageIdOfQuest(quest);
      const label = languageId === null ? undefined : languages.labels.get(languageId);
      if (label !== undefined) {
        result.set(quest.id, { quest_id: quest.id, total: 0, done: 0, label });
      }
    }
    return result;
  }, [counts, fitness, dev, knowledge, quests, languages.labels]);
  return useMemo(() => ({ byQuest, dailyQuestIds: languages.dailyQuestIds }), [byQuest, languages.dailyQuestIds]);
}

export interface QuestData {
  /** Alle Quests außer den archivierten. */
  readonly quests: readonly QuestRow[];
  readonly items: QuestItems;
}

const QuestDataContext = createContext<QuestData | null>(null);

/**
 * Quests und ihre Zählung einmal für alle Tabs. Quests und Home lesen dieselben Abfragen; liefe jede
 * zweimal, käme nach dem Schreiben die Zahl in der Liste spürbar nach der Zeile selbst (ADR 0027).
 */
export function QuestDataProvider({ client, children }: { client: SyncClient; children: ReactNode }) {
  const profile = useProfile(client);
  const today = useToday(profile.timeZone);
  const quests = useRows<QuestRow>(client.database, VISIBLE_QUESTS);
  const items = useQuestItems(client, quests, today, profile.timeZone);
  const value = useMemo(() => ({ quests, items }), [quests, items]);
  return <QuestDataContext.Provider value={value}>{children}</QuestDataContext.Provider>;
}

export function useQuestData(): QuestData {
  const data = useContext(QuestDataContext);
  if (data === null) {
    throw new Error('useQuestData braucht den QuestDataProvider aus app/(tabs)/_layout.tsx');
  }
  return data;
}
