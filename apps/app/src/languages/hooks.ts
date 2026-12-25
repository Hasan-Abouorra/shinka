/**
 * Daten einer Sprache für die Ansichten (ADR 0024). Die Abfragen lesen bei jeder Änderung neu, auch
 * wenn ein anderes Gerät bewertet hat; den Plan des Tages rechnet `planOf` daraus.
 */
import { useMemo } from 'react';
import { localDayOf } from '@shinka/core';
import type { VocabTemplate } from '@shinka/lenses';
import { useRows, useRowsState } from '../sync/hooks';
import type { SyncClient } from '../sync/sync-client';
import { useNow } from '../ui/now';
import {
  CARDS_OF_LANGUAGE,
  CARDS_OF_LANGUAGES,
  REVIEWS_OF_LANGUAGES,
  ENTRIES_OF_LANGUAGE,
  entryOf,
  LANGUAGE_BY_ID,
  languageOf,
  LANGUAGES,
  RECOGNITIONS_OF_DAY,
  REVIEWS_OF_LANGUAGE,
  TEMPLATE_OF_LANGUAGE,
  templateOf,
  type CardRow,
  type Entry,
  type EntryRow,
  type Language,
  type LanguageRow,
  type RecognitionRow,
  type ReviewRow,
} from './data';
import { dayLabel, planOf } from './day';

export function useLanguages(client: SyncClient): Language[] {
  const rows = useRows<LanguageRow>(client.database, LANGUAGES);
  return useMemo(() => rows.map(languageOf), [rows]);
}

export interface LanguageData {
  readonly loaded: boolean;
  readonly language: Language | null;
  readonly templateId: string | null;
  readonly template: VocabTemplate | null;
  readonly entries: readonly Entry[];
  readonly cards: readonly CardRow[];
  readonly reviews: readonly ReviewRow[];
  /** Heute wiedererkannte Karten aller Sprachen (ADR 0026); der Plan nimmt die eigenen. */
  readonly recognitions: readonly RecognitionRow[];
}

export function useLanguageData(client: SyncClient, languageId: string | null, today: string): LanguageData {
  const id = languageId ?? '';
  const { rows, loaded } = useRowsState<LanguageRow>(client.database, LANGUAGE_BY_ID, [id]);
  const templates = useRows<{ id: string; payload: string | null }>(client.database, TEMPLATE_OF_LANGUAGE, [id]);
  const entryRows = useRows<EntryRow>(client.database, ENTRIES_OF_LANGUAGE, [id]);
  // Karten und Bewertungen gehören zum Geladenen: Ohne sie zeigte die Lens kurz „0 von 3“ und hielte schon
  // wiederholte Karten für neu, bis die Bewertungen nachkommen.
  const cardState = useRowsState<CardRow>(client.database, CARDS_OF_LANGUAGE, [id]);
  const reviewState = useRowsState<ReviewRow>(client.database, REVIEWS_OF_LANGUAGE, [id]);
  const cards = cardState.rows;
  const reviews = reviewState.rows;
  const recognitions = useRows<RecognitionRow>(client.database, RECOGNITIONS_OF_DAY, [today]);
  const language = useMemo(() => (rows[0] === undefined ? null : languageOf(rows[0])), [rows]);
  const template = useMemo(
    () => (language === null ? null : templateOf(templates[0], language.code)),
    [language, templates],
  );
  const entries = useMemo(() => entryRows.map(entryOf), [entryRows]);
  return {
    loaded: loaded && cardState.loaded && reviewState.loaded,
    language,
    templateId: templates[0]?.id ?? null,
    template,
    entries,
    cards,
    reviews,
    recognitions,
  };
}

export interface LanguageProgress {
  /** „18 fällig · 5 neu“ je Sprache, für Liste und Board. */
  readonly labels: ReadonlyMap<string, string>;
  /** Die täglichen Quests der Sprachen; sie haken sich selbst ab (ADR 0024). */
  readonly dailyQuestIds: ReadonlySet<string>;
}

/** Stand aller Sprachen für den Quest-Screen; jede Minute neu, damit Lernschritte fällig werden. */
export function useLanguageProgress(client: SyncClient, timeZone: string): LanguageProgress {
  const languages = useLanguages(client);
  const cards = useRows<CardRow & { language_id: string }>(client.database, CARDS_OF_LANGUAGES);
  const reviews = useRows<ReviewRow & { language_id: string }>(client.database, REVIEWS_OF_LANGUAGES);
  const now = useNow(60_000);
  const today = localDayOf(new Date(now).toISOString(), timeZone);
  const recognitions = useRows<RecognitionRow>(client.database, RECOGNITIONS_OF_DAY, [today]);
  return useMemo(() => {
    const labels = new Map<string, string>();
    for (const language of languages) {
      const own = cards.filter((card) => card.language_id === language.id);
      const plan = planOf(
        language,
        own,
        reviews.filter((review) => review.language_id === language.id),
        { now: new Date(now).toISOString(), timeZone, recognitions },
      );
      labels.set(language.id, dayLabel(plan, own.length));
    }
    const dailyQuestIds = new Set(languages.map((language) => language.dailyQuestId).filter((id): id is string => id !== null));
    return { labels, dailyQuestIds };
  }, [languages, cards, reviews, recognitions, now, timeZone]);
}
