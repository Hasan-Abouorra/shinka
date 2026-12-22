import { describe, expect, it } from 'vitest';
import { cardRecognizedV1, entryWordKey, eventPayloads, MAX_IMPORT_ROWS, parseCsv, tagsOf, templateFor, vocabularyFromCsv, type VocabEntry } from '../src';

const SPANISH = templateFor('es');
const entry = (word: string, meaning: string): VocabEntry => ({
  v: 1,
  fields: [
    { key: 'word', value: word },
    { key: 'meaning', value: meaning },
  ],
});

describe('CSV lesen', () => {
  it('zerlegt nach RFC 4180 mit Anführungszeichen, Zeilenumbrüchen im Feld und Byte Order Mark', () => {
    const rows = parseCsv('\uFEFFlanguage,code,word,meaning\r\nSpanisch,es,"comer, almorzar","essen; ""zu Mittag""\nessen"\r\n\r\nSpanisch,es,beber,trinken');
    expect(rows).toEqual([
      { line: 1, cells: ['language', 'code', 'word', 'meaning'] },
      {
        line: 2,
        cells: ['Spanisch', 'es', 'comer, almorzar', 'essen; "zu Mittag"\nessen'],
      },
      { line: 5, cells: ['Spanisch', 'es', 'beber', 'trinken'] },
    ]);
  });

  it('erkennt Semikolon und Tabulator als Trennzeichen', () => {
    expect(parseCsv('Wort;Bedeutung\nbeber;trinken')[1]!.cells).toEqual(['beber', 'trinken']);
    expect(parseCsv('word\tmeaning\nbeber\ttrinken')[1]!.cells).toEqual(['beber', 'trinken']);
  });
});

describe('Einträge aus CSV', () => {
  it('liest das Format des Exports samt Tags und lässt Zeilen anderer Sprachen weg', () => {
    const csv = [
      'language,code,word,meaning,gender,conjugation,example,tags',
      'Spanisch,es,beber,trinken,,,Yo [bebo] agua.,Essen;Verben',
      'Spanisch (Mexiko),es-MX,camión,Bus,m,,,',
      'Französisch,fr,boire,trinken,,,,',
    ].join('\r\n');
    const result = vocabularyFromCsv(csv, SPANISH, 'es', []);
    expect(result.entries).toEqual([
      {
        line: 2,
        entry: {
          v: 1,
          fields: [
            { key: 'word', value: 'beber' },
            { key: 'meaning', value: 'trinken' },
            { key: 'example', value: 'Yo [bebo] agua.' },
          ],
        },
        tags: ['Essen', 'Verben'],
      },
      {
        line: 3,
        entry: {
          v: 1,
          fields: [
            { key: 'word', value: 'camión' },
            { key: 'meaning', value: 'Bus' },
            { key: 'gender', value: 'm' },
          ],
        },
        tags: [],
      },
    ]);
    expect(result).toMatchObject({
      duplicates: 0,
      otherLanguage: 1,
      problems: [],
    });
  });

  it('nimmt Spalten nach Beschriftung und ohne Kopfzeile Wort und Bedeutung', () => {
    const labelled = vocabularyFromCsv('Wort;Bedeutung;Beispielsatz\ncomer;essen;Como pan.', SPANISH, 'es', []);
    expect(labelled.entries[0]!.entry.fields).toEqual([
      { key: 'word', value: 'comer' },
      { key: 'meaning', value: 'essen' },
      { key: 'example', value: 'Como pan.' },
    ]);
    const plain = vocabularyFromCsv('comer,essen\nbeber,trinken,extra', SPANISH, 'es', []);
    expect(plain.entries.map((row) => row.entry)).toEqual([entry('comer', 'essen'), entry('beber', 'trinken')]);
  });

  it('überspringt Wörter, die es schon gibt oder die weiter oben stehen, ohne Groß- und Kleinschreibung', () => {
    const result = vocabularyFromCsv('word,meaning\nBeber,trinken (neu)\ncomer,essen\nComer,speisen', SPANISH, 'es', [entry('beber', 'trinken')]);
    expect(result.entries.map((row) => row.entry)).toEqual([entry('comer', 'essen')]);
    expect(result.duplicates).toBe(2);
    expect(entryWordKey(entry('Árbol ', 'Baum'), SPANISH, 'es')).toBe('word:árbol');
  });

  it('meldet Zeilen, denen ein Pflichtfeld fehlt, mit ihrer Nummer und unbekannte Spalten', () => {
    const result = vocabularyFromCsv('word,meaning,notiz\nbeber,,x\n,essen,y\ncomer,essen,z', SPANISH, 'es', []);
    expect(result.entries.map((row) => row.line)).toEqual([4]);
    expect(result.problems).toEqual([
      {
        line: 1,
        message: 'Diese Spalten kennt die Vorlage nicht; sie bleiben leer: notiz.',
      },
      { line: 2, message: 'Bedeutung fehlt.' },
      { line: 3, message: 'Wort fehlt.' },
    ]);
  });

  it('liest höchstens 2.000 Einträge und sagt, wo es aufhört', () => {
    const lines = ['word,meaning', ...Array.from({ length: MAX_IMPORT_ROWS + 3 }, (_, index) => `wort${index},bedeutung${index}`)];
    const result = vocabularyFromCsv(lines.join('\n'), SPANISH, 'es', []);
    expect(result.entries).toHaveLength(MAX_IMPORT_ROWS);
    expect(result.problems).toEqual([
      {
        line: MAX_IMPORT_ROWS + 2,
        message: 'Mehr als 2.000 Einträge: Ab hier liest der Import nicht weiter.',
      },
    ]);
  });

  it('meldet eine leere Datei', () => {
    expect(vocabularyFromCsv('\uFEFF\r\n', SPANISH, 'es', []).problems).toEqual([{ line: 1, message: 'Die Datei enthält keine Zeilen.' }]);
  });

  it('teilt die Regel für Tags mit dem Formular', () => {
    expect(tagsOf('Essen; Verben, essen')).toEqual(['Essen', 'Verben']);
  });
});

describe('Wiedererkannte Karte', () => {
  it('hat Karte, Tag und Übungsform, aber keine Bewertung', () => {
    const payload = {
      v: 1,
      cardId: '0193a5b0-7c00-7000-8000-000000000001',
      day: '2026-12-23',
      method: 'matching',
    };
    expect(cardRecognizedV1.safeParse(payload).success).toBe(true);
    expect(cardRecognizedV1.safeParse({ ...payload, method: 'typing' }).success).toBe(false);
    expect(cardRecognizedV1.safeParse({ ...payload, rating: 3 }).success).toBe(false);
    expect(eventPayloads['language.card_recognized']).toBeDefined();
  });
});
