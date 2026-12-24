import { createContext, useContext, useMemo, type ReactNode } from 'react';
import type { AnyDomainEvent } from '@shinka/core';
import { useRows } from '../sync/hooks';
import type { SyncClient } from '../sync/sync-client';
import { HOME_EVENTS, toEvent, type EventRow } from './events';

const EventDataContext = createContext<readonly AnyDomainEvent[] | null>(null);

/**
 * Alle Ereignisse des Kontos, einmal gelesen für Home und Progress (ADR 0029). Zwei Watcher auf dieselbe
 * Abfrage hätten jede Änderung doppelt gelesen und beide Screens verzögert, wie bei den Quests (ADR 0027).
 */
export function EventDataProvider({ client, children }: { client: SyncClient; children: ReactNode }) {
  const rows = useRows<EventRow>(client.database, HOME_EVENTS);
  const events = useMemo(
    () => rows.map((row) => toEvent(row, client.session.userId)).filter((event) => event !== null),
    [rows, client.session.userId],
  );
  return <EventDataContext.Provider value={events}>{children}</EventDataContext.Provider>;
}

export function useEvents(): readonly AnyDomainEvent[] {
  const events = useContext(EventDataContext);
  if (events === null) {
    throw new Error('useEvents braucht den EventDataProvider aus app/(tabs)/_layout.tsx');
  }
  return events;
}
