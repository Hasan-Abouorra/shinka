/**
 * Keine Inhalte in Logs, Absturzberichten oder Caches (E10, ADR 0012).
 *
 * `safeForLog` lässt nur Struktur durch: Schlüssel aus einer festen Liste mit kurzen,
 * einfachen Werten wie IDs, Tabellen, Operationen und Status. Alles andere, etwa Titel,
 * Notizen, Nutzlasten, Tokens oder Schlüssel, wird ersetzt. Eine Liste erlaubter
 * Schlüssel ist sicherer als eine Liste verbotener: Neue Felder bleiben standardmäßig draußen.
 */

const SAFE_KEYS = new Set([
  'id',
  'user_id',
  'userId',
  'device_id',
  'deviceId',
  'table',
  'op',
  'status',
  'type',
  'kind',
  'lens',
  'stat',
  'v',
  'version',
  'count',
  'code',
  'occurred_at',
  'occurredAt',
  'local_day',
  'localDay',
  'decision',
  'confidence',
]);

const MAX_SAFE_TEXT = 80;
export const REDACTED = '[entfernt]';

function safeValue(value: unknown): unknown {
  if (value === null || typeof value === 'number' || typeof value === 'boolean') {
    return value;
  }
  if (typeof value === 'string' && value.length <= MAX_SAFE_TEXT && !/\s/u.test(value)) {
    return value;
  }
  return REDACTED;
}

export function safeForLog(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map((entry) => safeForLog(entry));
  }
  if (value !== null && typeof value === 'object') {
    const result: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value)) {
      if (!SAFE_KEYS.has(key)) {
        result[key] = REDACTED;
      } else if (entry !== null && typeof entry === 'object') {
        result[key] = safeForLog(entry);
      } else {
        result[key] = safeValue(entry);
      }
    }
    return result;
  }
  return safeValue(value);
}
