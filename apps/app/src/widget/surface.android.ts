import { SIGNED_OUT_WIDGET, type TodayWidgetProps } from './props';
import { widgetSurface } from './today';
import { todayWidget } from './today-widget';

/**
 * Widget „Heute“ auf Android (ADR 0035, Punkt 8): `updateSnapshot` legt den Stand ab und zeichnet alle Widgets neu,
 * die auf dem Homescreen liegen. Beim Abmelden zeigt es wieder den Stand ohne Konto (Punkt 7, ADR 0012).
 */
export const widgetAvailable = true;

const surface = widgetSurface((props) => todayWidget.updateSnapshot(props));

export function showToday(props: TodayWidgetProps): void {
  surface.show(props);
}

export function clearToday(): void {
  surface.clear(SIGNED_OUT_WIDGET);
}

export function resumeToday(): void {
  surface.resume();
}
