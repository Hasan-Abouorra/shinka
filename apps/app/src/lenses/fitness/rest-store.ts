import { useSyncExternalStore } from 'react';
import { AppState, Vibration } from 'react-native';
import { EXTEND_SECONDS, extendRest, isOver, startRest, type RestTimer } from './rest';

/**
 * Die eine laufende Pause der App (ADR 0022). Sie gehört keinem Screen, damit sie weiterläuft, wenn man
 * kurz in die Liste wechselt. Am Ende vibriert das Telefon, sofern die App gerade läuft; kommt sie aus
 * dem Hintergrund zurück, gilt eine abgelaufene Pause sofort als vorbei. Alles ohne Netz.
 */
export interface RestState {
  readonly timer: RestTimer | null;
  /** Gerade abgelaufene Pause, damit die Lens kurz „Pause vorbei“ zeigt. */
  readonly ended: { readonly questId: string; readonly next: string } | null;
}

/** So lange zeigt die Lens „Pause vorbei“, wenn niemand weitermacht. */
const ENDED_VISIBLE_MS = 8_000;
/** Zweimal kurz, damit man es auch mit dem Telefon auf der Bank merkt. */
const END_PATTERN = [0, 400, 200, 400];

let state: RestState = { timer: null, ended: null };
const listeners = new Set<() => void>();
let endTimeout: ReturnType<typeof setTimeout> | null = null;
let endedTimeout: ReturnType<typeof setTimeout> | null = null;

function set(next: RestState): void {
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
  if (state.timer !== null) {
    endTimeout = setTimeout(check, Math.max(0, state.timer.endsAt - Date.now()) + 20);
  }
}

function check(): void {
  const timer = state.timer;
  if (timer === null) {
    return;
  }
  if (!isOver(timer, Date.now())) {
    schedule();
    return;
  }
  Vibration.vibrate(END_PATTERN);
  set({ timer: null, ended: { questId: timer.questId, next: timer.next } });
  if (endedTimeout !== null) {
    clearTimeout(endedTimeout);
  }
  endedTimeout = setTimeout(() => {
    if (state.ended !== null) {
      set({ ...state, ended: null });
    }
  }, ENDED_VISIBLE_MS);
}

// Timer im Hintergrund laufen nicht zuverlässig; beim Zurückkehren rechnet die Pause neu.
AppState.addEventListener('change', (status) => {
  if (status === 'active') {
    check();
  }
});

export const restStore = {
  /** Startet die Pause nach einem Satz; eine laufende Pause ersetzt sie. */
  start(questId: string, seconds: number, next: string): void {
    set({ timer: startRest(questId, seconds, next, Date.now()), ended: null });
  },
  extend(): void {
    if (state.timer !== null) {
      set({ ...state, timer: extendRest(state.timer, EXTEND_SECONDS, Date.now()) });
    }
  },
  /** „Weiter“: Pause beenden, ohne zu vibrieren. */
  skip(): void {
    set({ timer: null, ended: null });
  },
  dismiss(): void {
    if (state.ended !== null) {
      set({ ...state, ended: null });
    }
  },
  subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  snapshot(): RestState {
    return state;
  },
};

export function useRest(): RestState {
  return useSyncExternalStore(restStore.subscribe, restStore.snapshot, restStore.snapshot);
}
