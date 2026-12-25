import { useSyncExternalStore } from 'react';
import { AppState, Vibration } from 'react-native';
import { elapsedMinutes, isFocusOver, pauseFocus, resumeFocus, startFocus, type FocusSession } from './focus';

/**
 * Die eine Fokus-Session der App (ADR 0023, Punkt 2). Sie gehört keinem Screen, damit sie weiterläuft,
 * wenn man die Quest verlässt. Am Ende vibriert das Telefon, sofern die App läuft, und das Ereignis mit
 * den gelaufenen Minuten wird geschrieben; früh beendet zählen die gelaufenen ganzen Minuten, unter
 * einer Minute nichts. Alles ohne Netz.
 */

/** Schreibt das Ereignis einer beendeten Session. */
export type RecordFocus = (questId: string, minutes: number, endedAt: string) => Promise<void>;

export interface FocusState {
  readonly session: FocusSession | null;
  /** Gerade beendete Session: was festgehalten wurde; `minutes` 0 heißt nichts. */
  readonly finished: { readonly questId: string; readonly minutes: number; readonly complete: boolean } | null;
}

/** So lange zeigt die Quest, was festgehalten wurde. */
const FINISHED_VISIBLE_MS = 10_000;
const END_PATTERN = [0, 400, 200, 400];

let state: FocusState = { session: null, finished: null };
let record: RecordFocus | null = null;
const listeners = new Set<() => void>();
let endTimeout: ReturnType<typeof setTimeout> | null = null;
let finishedTimeout: ReturnType<typeof setTimeout> | null = null;

function set(next: FocusState): void {
  state = next;
  schedule();
  for (const listener of listeners) {
    listener();
  }
}

function schedule(): void {
  if (endTimeout !== null) {
    clearTimeout(endTimeout);
    endTimeout = null;
  }
  const session = state.session;
  if (session !== null && session.endsAt !== null) {
    endTimeout = setTimeout(check, Math.max(0, session.endsAt - Date.now()) + 20);
  }
}

function finish(session: FocusSession, minutes: number, complete: boolean, endedAt: number): void {
  const write = record;
  record = null;
  set({ session: null, finished: { questId: session.questId, minutes: Math.max(0, minutes), complete } });
  if (write !== null && minutes >= 1) {
    write(session.questId, minutes, new Date(endedAt).toISOString()).catch(() => undefined);
  }
  if (finishedTimeout !== null) {
    clearTimeout(finishedTimeout);
  }
  finishedTimeout = setTimeout(() => {
    if (state.finished !== null) {
      set({ ...state, finished: null });
    }
  }, FINISHED_VISIBLE_MS);
}

function check(): void {
  const session = state.session;
  if (session === null || session.endsAt === null) {
    return;
  }
  if (!isFocusOver(session, Date.now())) {
    schedule();
    return;
  }
  Vibration.vibrate(END_PATTERN);
  finish(session, Math.floor(session.totalSeconds / 60), true, session.endsAt);
}

AppState.addEventListener('change', (status) => {
  if (status === 'active') {
    check();
  }
});

export const focusStore = {
  /** Startet eine Session; läuft schon eine, bleibt es bei ihr und die Antwort ist `false`. */
  start(questId: string, title: string, minutes: number, write: RecordFocus): boolean {
    if (state.session !== null) {
      return false;
    }
    record = write;
    set({ session: startFocus(questId, title, minutes, Date.now()), finished: null });
    return true;
  },
  pause(): void {
    if (state.session !== null) {
      set({ ...state, session: pauseFocus(state.session, Date.now()) });
    }
  },
  resume(): void {
    if (state.session !== null) {
      set({ ...state, session: resumeFocus(state.session, Date.now()) });
    }
  },
  /** „Beenden“: hält die gelaufenen ganzen Minuten fest. */
  end(): void {
    const session = state.session;
    if (session !== null) {
      const now = Date.now();
      finish(session, elapsedMinutes(session, now), false, now);
    }
  },
  dismiss(): void {
    if (state.finished !== null) {
      set({ ...state, finished: null });
    }
  },
  /** Beim Abmelden (ADR 0012): Die Session gehört zum Konto und endet ohne Ereignis und ohne Vibration. */
  discard(): void {
    record = null;
    if (state.session !== null || state.finished !== null) {
      set({ session: null, finished: null });
    }
  },
  subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  snapshot(): FocusState {
    return state;
  },
};

export function useFocus(): FocusState {
  return useSyncExternalStore(focusStore.subscribe, focusStore.snapshot, focusStore.snapshot);
}
