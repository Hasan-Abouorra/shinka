import { countsPages, sourcePercent, type SourcePayload } from '@shinka/lenses';

/** Texte der Wissens-Lens ohne UI, damit die Tests sie ohne React Native prüfen. */

/** So viele Seiten gehen die Knöpfe „−“ und „+“ weiter; ohne Seitenzahl sind es 5 Prozent. */
export const PAGE_STEP = 10;

/** Erste Wörter eines Textes für Chips und Listen; gekürzt wird möglichst an einer Wortgrenze. */
export function shortText(text: string, max = 48): string {
  const chars = Array.from(text.replace(/\s+/gu, ' ').trim());
  if (chars.length <= max) {
    return chars.join('');
  }
  const head = chars.slice(0, max - 1);
  const space = head.lastIndexOf(' ');
  return `${(space > max / 2 ? head.slice(0, space) : head).join('').trimEnd()}…`;
}

export function countLabel(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}

/** „Winkler, Weimar 1918–1933“: Nachname und Anfang des Titels, wie im Prototyp. */
export function sourceShortLabel(source: { readonly payload: Pick<SourcePayload, 'author' | 'title'> }): string {
  const { author, title } = source.payload;
  const last = author?.trim().split(/\s+/u).at(-1);
  return last === undefined || last === '' ? shortText(title, 40) : `${last}, ${shortText(title, 32)}`;
}

export function progressText(source: SourcePayload): string {
  const percent = sourcePercent(source);
  if (countsPages(source)) {
    return `${source.pagesRead ?? 0} von ${source.pagesTotal} Seiten · ${percent} %`;
  }
  return `${percent} % gelesen`;
}
