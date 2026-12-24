/** Texte des Profils (ADR 0030), rein und ohne React. */

/** „seit einem Tag dabei“ oder „seit 12 Tagen dabei“. */
export function sinceLabel(days: number): string {
  return days <= 1 ? 'seit einem Tag dabei' : `seit ${days} Tagen dabei`;
}

/** „1 aktiver Tag pro Woche“ oder „5 aktive Tage pro Woche“. */
export function targetLabel(target: number): string {
  return target === 1 ? '1 aktiver Tag pro Woche' : `${target} aktive Tage pro Woche`;
}
