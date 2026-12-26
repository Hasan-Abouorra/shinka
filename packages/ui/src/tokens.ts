/**
 * Design-Tokens aus dem Konzept und dem Prototyp. Farben stammen aus den
 * japanischen Traditionsfarben; jede Welt hat dieselben Rollen.
 */

export const WORLDS = ['yoru', 'asa', 'sumi'] as const;
export type World = (typeof WORLDS)[number];

export interface ColorTokens {
  /** Grund aller Screens. */
  readonly bg: string;
  readonly surface: string;
  readonly surface2: string;
  readonly line: string;
  readonly ink: string;
  readonly muted: string;
  readonly dev: string;
  readonly fit: string;
  readonly lng: string;
  readonly knw: string;
  readonly grw: string;
  /** Farbe der Systemfenster. */
  readonly system: string;
  readonly button: string;
  readonly buttonText: string;
  readonly critical: string;
  readonly positive: string;
  /** Bewertung „Schwer“ in der Sprach-Lens (ADR 0030; vorher fest im Code für Yoru). */
  readonly caution: string;
  /** Bewertung „Leicht“ in der Sprach-Lens. */
  readonly calm: string;
}

export const COLORS: { readonly [K in World]: ColorTokens } = {
  /** 夜 Nacht in Indigo, Standard. */
  yoru: {
    bg: '#0C1430',
    surface: '#141E40',
    surface2: '#1C2852',
    line: 'rgba(196,208,255,.13)',
    ink: '#EEF0F7',
    muted: '#A3ACCD',
    dev: '#26ADBD',
    fit: '#EE5E36',
    lng: '#A285EE',
    knw: '#CC9220',
    grw: '#33A47A',
    system: '#BFD6FF',
    button: '#EEF0F7',
    buttonText: '#0C1430',
    critical: '#FF8A80',
    positive: '#5CD39A',
    caution: '#F2B35B',
    calm: '#8FD3FF',
  },
  /**
   * 朝 kühles Morgenlicht; Bereichsfarben dunkler gesetzt, so dass sie als Text auf jeder Fläche 4,5:1 erreichen
   * (ADR 0042; vorher #0B8FA3, #D9481F, #7B5CD6, #B5800E und #17866A).
   */
  asa: {
    bg: '#F3F5FA',
    surface: '#FFFFFF',
    surface2: '#E6EAF4',
    line: 'rgba(15,27,61,.12)',
    ink: '#0F1B3D',
    muted: '#56607F',
    dev: '#097282',
    fit: '#B83D1A',
    lng: '#7150D3',
    knw: '#88600B',
    grw: '#14755C',
    system: '#3557C9',
    button: '#0F1B3D',
    buttonText: '#FFFFFF',
    critical: '#C62828',
    // Etwas dunkler als #17803D, damit Text auch auf surface2 4,5:1 erreicht (Abschnitt 45 der Bestandsaufnahme).
    positive: '#157739',
    caution: '#8F5F00',
    calm: '#1F65A8',
  },
  /** 墨 Tusche auf Papier; nur Erfolge bekommen den roten Stempel. */
  sumi: {
    bg: '#FFFFFF',
    surface: '#F4F4F4',
    surface2: '#E6E6E6',
    line: 'rgba(0,0,0,.14)',
    ink: '#111111',
    muted: '#5A5A5A',
    dev: '#2B2B2B',
    fit: '#2B2B2B',
    lng: '#2B2B2B',
    knw: '#2B2B2B',
    grw: '#2B2B2B',
    // Der rote Stempel, etwas dunkler als #C8322B: Als Text, etwa „gestern“ bei einer überfälligen Quest, erreicht er so
    // auch auf surface2 4,5:1 (Abschnitt 45 der Bestandsaufnahme).
    system: '#BE2F29',
    button: '#111111',
    buttonText: '#FFFFFF',
    critical: '#BE2F29',
    positive: '#111111',
    caution: '#5A5A5A',
    calm: '#2B2B2B',
  },
};

export const TYPOGRAPHY = {
  families: {
    ui: 'M PLUS 1',
    code: 'M PLUS 1 Code',
    rounded: 'M PLUS Rounded 1c',
    display: 'Shippori Mincho B1',
  },
  /** Klassische Skala in px. */
  scale: [12, 14, 16, 18, 21, 24, 36, 48],
} as const;

export const MOTION = {
  feedbackMs: 120,
  transitionMs: 240,
  /** Nur das Öffnen einer Lens ist inszeniert. */
  lensOpenMs: 480,
} as const;

export const BREAKPOINTS = {
  tablet: 768,
  desktop: 1200,
} as const;
