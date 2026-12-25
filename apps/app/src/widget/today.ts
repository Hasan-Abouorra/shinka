/**
 * Stand des Widgets „Heute“ (ADR 0035, Punkt 8) als reine Rechnung: dieselbe Hauptquest und derselbe Fortschritt
 * wie auf Home, fertig als Text. Was das System davon zeigt, schreibt `surface.android.ts`.
 */
import type { ColorTokens } from '@shinka/ui';
import { dateLabel, todaysQuests } from '../home/episode';
import { todayProgress, type CompletionEventRow } from '../quests/progress';
import type { QuestRow } from '../quests/rows';
import type { TodayWidgetProps } from './props';

export function todayWidgetProps(
  quests: readonly QuestRow[],
  completions: readonly CompletionEventRow[],
  today: string,
  palette: Pick<ColorTokens, 'surface' | 'surface2' | 'ink' | 'muted' | 'positive'>,
): TodayWidgetProps {
  const main = todaysQuests(quests, today)[0] ?? null;
  const { done, total } = todayProgress(quests, completions, today);
  return {
    day: dateLabel(today),
    progress: total === 0 ? 'Heute steht nichts an.' : `${done} von ${total} erledigt`,
    share: total === 0 ? 0 : Math.round((done / total) * 100) / 100,
    label: 'Hauptquest',
    main: main !== null ? main.title : done > 0 ? 'Für heute ist alles erledigt.' : 'Für heute ist nichts geplant.',
    bg: palette.surface,
    ink: palette.ink,
    muted: palette.muted,
    bar: palette.positive,
    track: palette.surface2,
  };
}

/**
 * Schreibt neue Stände nur, wenn sie sich ändern, und nach dem Abmelden gar nicht mehr, bis ein Konto die App wieder
 * nutzt (ADR 0035, Punkt 7). Sonst könnte ein Durchlauf, der beim Abmelden noch lief, die Hauptquest zurücklegen.
 */
export interface WidgetSurface {
  show(props: TodayWidgetProps): void;
  clear(signedOut: TodayWidgetProps): void;
  resume(): void;
}

export function widgetSurface(write: (props: TodayWidgetProps) => void): WidgetSurface {
  let paused = false;
  let last: string | null = null;
  return {
    show(props) {
      const json = JSON.stringify(props);
      if (paused || json === last) {
        return;
      }
      last = json;
      write(props);
    },
    clear(signedOut) {
      paused = true;
      last = null;
      write(signedOut);
    },
    resume() {
      paused = false;
    },
  };
}
