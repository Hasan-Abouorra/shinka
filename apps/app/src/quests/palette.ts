import { questDraft, type CaptureResult, type DraftContext, type LensId } from '@shinka/lenses';
import type { QuestRow } from './rows';

/** Wohin ein Befehl der Palette führt. */
export type GoTarget = 'home' | 'list' | 'board' | 'capture';

export type PaletteEntry =
  | {
      readonly kind: 'create';
      readonly key: string;
      /** Bereich, mit dem die Quest entsteht; Sprache ohne angelegte Sprache als allgemein (ADR 0024). */
      readonly lens: LensId;
      /** Bereich, den der Nutzer statt der Erkennung wählt; daraus lernt die Typerkennung. */
      readonly chosen: LensId | null;
      readonly pendingLens: LensId | null;
      readonly title: string;
    }
  | { readonly kind: 'open'; readonly key: string; readonly quest: QuestRow }
  | { readonly kind: 'go'; readonly key: string; readonly target: GoTarget; readonly label: string };

export const GO_COMMANDS: readonly { readonly target: GoTarget; readonly label: string; readonly words: string }[] = [
  { target: 'home', label: 'Zu Home', words: 'home start übersicht xp stufen' },
  { target: 'list', label: 'Quests als Liste', words: 'quests liste' },
  { target: 'board', label: 'Quests als Board', words: 'quests board kanban spalten' },
  { target: 'capture', label: 'Neue Quest im Formular', words: 'neue quest formular schnellerfassung anlegen' },
];

/** Höchstens so viele gefundene Quests, damit die Palette kurz bleibt. */
export const MAX_FOUND = 5;

function normalize(text: string): string {
  return text.normalize('NFKC').toLocaleLowerCase('de').trim();
}

/** Jedes Wort der Suche steckt im Text. */
export function matches(haystack: string, query: string): boolean {
  const target = normalize(haystack);
  const words = normalize(query).split(/\s+/u).filter((word) => word !== '');
  return words.length > 0 && words.every((word) => target.includes(word));
}

/**
 * Einträge der Befehlspalette (ADR 0021). Mit Text zuerst Anlegen mit dem erkannten Bereich, bei
 * Unsicherheit auch mit den Vorschlägen, dann passende Quests, dann passende Befehle. Ohne Text nur
 * die Befehle. `detect` ist die Typerkennung mit Vokabular und Datum des Nutzers, `context` kennt die
 * angelegten Sprachen.
 */
export function paletteEntries(
  text: string,
  quests: readonly QuestRow[],
  detect: (input: string, lens?: LensId) => CaptureResult,
  context: DraftContext = {},
): PaletteEntry[] {
  if (text.trim() === '') {
    return GO_COMMANDS.map(({ target, label }) => ({ kind: 'go', key: `go-${target}`, target, label }));
  }
  const detected = detect(text);
  const draft = questDraft(detected, undefined, context);
  const creates: PaletteEntry[] = draft.valid
    ? [{ kind: 'create', key: `create-${draft.lens}`, lens: draft.lens, chosen: null, pendingLens: draft.pendingLens, title: draft.title }]
    : [];
  for (const lens of detected.suggestions) {
    const alternative = questDraft(detect(text, lens), undefined, context);
    if (alternative.valid && !creates.some((entry) => entry.kind === 'create' && entry.lens === alternative.lens)) {
      creates.push({
        kind: 'create',
        key: `create-${alternative.lens}`,
        lens: alternative.lens,
        chosen: lens,
        pendingLens: alternative.pendingLens,
        title: alternative.title,
      });
    }
  }
  const found: PaletteEntry[] = quests
    .filter((quest) => quest.status !== 'archived' && matches(quest.title, text))
    .sort((a, b) => Number(a.status === 'done') - Number(b.status === 'done') || a.title.localeCompare(b.title, 'de'))
    .slice(0, MAX_FOUND)
    .map((quest) => ({ kind: 'open', key: `open-${quest.id}`, quest }));
  const commands: PaletteEntry[] = GO_COMMANDS.filter(({ label, words }) => matches(`${label} ${words}`, text)).map(
    ({ target, label }) => ({ kind: 'go', key: `go-${target}`, target, label }),
  );
  return [...creates, ...found, ...commands];
}

/** J und K: nächste oder vorige Quest; ohne Auswahl die erste bzw. letzte; an den Enden bleibt sie stehen. */
export function stepSelection(order: readonly string[], current: string | null, step: 1 | -1): string | null {
  if (order.length === 0) {
    return null;
  }
  const index = current === null ? -1 : order.indexOf(current);
  if (index === -1) {
    return step === 1 ? order[0]! : order[order.length - 1]!;
  }
  return order[Math.min(Math.max(index + step, 0), order.length - 1)]!;
}
