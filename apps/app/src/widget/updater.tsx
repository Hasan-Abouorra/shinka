import { useEffect } from 'react';
import { useProfile } from '../account/profile';
import { COMPLETION_EVENTS_TODAY, type CompletionEventRow } from '../quests/progress';
import { VISIBLE_QUESTS, type QuestRow } from '../quests/rows';
import { useToday } from '../quests/today';
import { useRowsState } from '../sync/hooks';
import type { SyncClient } from '../sync/sync-client';
import { colors } from '../ui/theme';
import { resumeToday, showToday, widgetAvailable } from './surface';
import { todayWidgetProps } from './today';

/**
 * Hält das Widget „Heute“ auf dem Stand (ADR 0035, Punkt 8), solange ein Konto angemeldet ist: wenn sich Quests,
 * das Abhaken von heute oder der Tag ändern. Erst wenn beide Abfragen geantwortet haben, damit das Widget beim
 * Start nicht kurz „Heute steht nichts an.“ zeigt.
 */
export function TodayWidgetUpdater({ client }: { client: SyncClient }) {
  const profile = useProfile(client);
  const today = useToday(profile.timeZone);
  const quests = useRowsState<QuestRow>(client.database, VISIBLE_QUESTS);
  const completions = useRowsState<CompletionEventRow>(client.database, COMPLETION_EVENTS_TODAY, [today]);

  // Ein angemeldetes Konto schreibt wieder; nach dem Abmelden hielt `clearToday` das Widget an.
  useEffect(() => {
    resumeToday();
  }, [client]);

  const ready = quests.loaded && completions.loaded;
  useEffect(() => {
    if (!widgetAvailable || !ready) {
      return;
    }
    try {
      showToday(todayWidgetProps(quests.rows, completions.rows, today, colors));
    } catch {
      // Scheitert das Schreiben, bleibt das Widget beim letzten Stand; Inhalte gehören nicht ins Log.
    }
  }, [ready, quests.rows, completions.rows, today]);

  return null;
}
