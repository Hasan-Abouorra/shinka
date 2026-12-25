/**
 * Was das Widget „Heute“ zeigt (ADR 0035, Punkt 8): fertige Texte und Farben. Das Widget rechnet nichts; die App
 * schreibt diesen Stand, wenn er sich ändert. Ohne Importe, weil auch das Widget beim Bauen diese Datei lädt.
 */
export interface TodayWidgetProps {
  /** „Donnerstag, 24. Dezember“: So sieht man einem Stand von gestern an, dass die App seitdem nicht lief. */
  readonly day: string;
  /** „2 von 5 erledigt“ oder „Heute steht nichts an.“ */
  readonly progress: string;
  /** Erledigter Anteil von 0 bis 1 für den Balken. */
  readonly share: number;
  /** „Hauptquest“; abgemeldet leer. */
  readonly label: string;
  /** Titel der Hauptquest oder ein Satz, wenn es keine gibt. */
  readonly main: string;
  /** Farben der Welt des Profils (ADR 0030). */
  readonly bg: string;
  readonly ink: string;
  readonly muted: string;
  readonly bar: string;
  readonly track: string;
}

/** Vor der ersten Anmeldung und nach dem Abmelden (ADR 0012): nichts aus einem Konto, Farben von Yoru. */
export const SIGNED_OUT_WIDGET: TodayWidgetProps = {
  day: 'SHINKA',
  progress: 'Nicht angemeldet',
  share: 0,
  label: '',
  main: 'Öffne SHINKA, um deinen Tag zu sehen.',
  bg: '#141E40',
  ink: '#EEF0F7',
  muted: '#A3ACCD',
  bar: '#5CD39A',
  track: '#1C2852',
};
