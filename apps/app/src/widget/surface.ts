import type { TodayWidgetProps } from './props';

/**
 * Das Widget „Heute“ gibt es bisher nur auf Android (ADR 0035, Punkt 8); `surface.android.ts` schreibt es. Auf iOS
 * und im Browser ohne Wirkung: iOS-Widgets warten auf ein Konto bei Apple.
 */
export const widgetAvailable = false;

export function showToday(_props: TodayWidgetProps): void {}

export function clearToday(): void {}

export function resumeToday(): void {}
