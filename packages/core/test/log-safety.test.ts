import { describe, expect, it } from 'vitest';
import { REDACTED, safeForLog } from '../src';

describe('safeForLog', () => {
  it('lässt Struktur durch und ersetzt Inhalte', () => {
    const operation = {
      op: 'PATCH',
      table: 'quests',
      id: '0193a5b0-7c00-7000-8000-000000000c01',
      data: { title: 'Arzttermin wegen Rückenschmerzen', payload: { v: 1, researchQuestion: 'privat' } },
      field_versions: { title: '000001765234567890-00000-0193a5b0-7c00-7000-8000-00000000d001' },
    };
    expect(safeForLog(operation)).toEqual({
      op: 'PATCH',
      table: 'quests',
      id: '0193a5b0-7c00-7000-8000-000000000c01',
      data: REDACTED,
      field_versions: REDACTED,
    });
  });

  it('entfernt Tokens, Schlüssel und unbekannte Felder', () => {
    expect(safeForLog({ token: 'eyJhbGciOi', encryptionKey: 'geheim', neuesFeld: 'x' })).toEqual({
      token: REDACTED,
      encryptionKey: REDACTED,
      neuesFeld: REDACTED,
    });
  });

  it('ersetzt auch Freitext unter erlaubten Schlüsseln', () => {
    expect(safeForLog({ status: 'Mein geheimer Text mit Leerzeichen' })).toEqual({ status: REDACTED });
    expect(safeForLog([{ id: 'a' }, 'Freitext mit Inhalt'])).toEqual([{ id: 'a' }, REDACTED]);
  });
});
