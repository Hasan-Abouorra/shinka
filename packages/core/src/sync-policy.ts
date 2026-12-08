/**
 * Konfliktregeln je Tabelle (Anforderung R1, ADR 0005). App und Server nutzen
 * dieselbe Liste: Sie wird nach `contracts/generated/sync-policies.properties`
 * exportiert, und ein Test im Java-Backend prüft, dass dessen Liste gleich ist.
 */

export const SYNC_POLICIES = ['fields-lww', 'append-only', 'server-managed', 'local-only'] as const;

/**
 * - `fields-lww`: einfache Felder; letzter Schreiber gewinnt je Feld, eine Löschung gewinnt.
 * - `append-only`: Ereignisse; nur anhängen, nie ändern oder löschen.
 * - `server-managed`: nur der Server schreibt, Geräte lesen.
 * - `local-only`: abgeleitete Werte nur auf dem Gerät, nie synchronisiert.
 */
export type SyncPolicy = (typeof SYNC_POLICIES)[number];

export const SYNC_TABLES = {
  users: 'server-managed',
  identities: 'server-managed',
  profiles: 'fields-lww',
  devices: 'fields-lww',
  campaigns: 'fields-lww',
  missions: 'fields-lww',
  quests: 'fields-lww',
  quest_items: 'fields-lww',
  notes: 'fields-lww',
  languages: 'fields-lww',
  vocab_templates: 'fields-lww',
  vocab_entries: 'fields-lww',
  cards: 'fields-lww',
  card_states: 'local-only',
  review_logs: 'append-only',
  events: 'append-only',
  adaptations: 'fields-lww',
  upload_errors: 'server-managed',
} as const satisfies Record<string, SyncPolicy>;

export type SyncTable = keyof typeof SYNC_TABLES;

/** Operationen der Upload-Queue, wie PowerSync sie liefert. */
export const UPLOAD_OPERATIONS = ['PUT', 'PATCH', 'DELETE'] as const;
export type UploadOperationType = (typeof UPLOAD_OPERATIONS)[number];

/**
 * Antwort des Servers je Operation. Abgelehnte Operationen blockieren die Queue
 * nicht: Der Server quittiert sie und legt den Grund in `upload_errors` ab.
 * - `APPLIED`: übernommen.
 * - `DUPLICATE`: Ereignis-ID oder fachlicher Schlüssel war schon bekannt; nichts geändert.
 * - `IGNORED_DELETED`: Feldänderung an einer gelöschten Zeile; die Löschung gewinnt.
 * - `REJECTED`: ungültig oder nicht erlaubt.
 */
export const UPLOAD_STATUSES = ['APPLIED', 'DUPLICATE', 'IGNORED_DELETED', 'REJECTED'] as const;
export type UploadStatus = (typeof UPLOAD_STATUSES)[number];

const ALLOWED_OPERATIONS: Readonly<Record<SyncPolicy, readonly UploadOperationType[]>> = {
  'fields-lww': ['PUT', 'PATCH', 'DELETE'],
  'append-only': ['PUT'],
  'server-managed': [],
  'local-only': [],
};

export function policyOf(table: string): SyncPolicy | undefined {
  return Object.hasOwn(SYNC_TABLES, table) ? SYNC_TABLES[table as SyncTable] : undefined;
}

export function allowedOperations(policy: SyncPolicy): readonly UploadOperationType[] {
  return ALLOWED_OPERATIONS[policy];
}

/** Stabile Textform für Java: `tabelle=regel`, alphabetisch sortiert. */
export function syncPoliciesAsProperties(): string {
  const lines = Object.entries(SYNC_TABLES)
    .sort(([a], [b]) => a.localeCompare(b, 'en'))
    .map(([table, policy]) => `${table}=${policy}`);
  return ['# Generiert aus packages/core/src/sync-policy.ts. Nicht von Hand ändern.', ...lines, ''].join('\n');
}

/** Operationen und Antworten des Upload-Protokolls als Textform für Java. */
export function syncProtocolAsProperties(): string {
  return [
    '# Generiert aus packages/core/src/sync-policy.ts. Nicht von Hand ändern.',
    `upload.operations=${UPLOAD_OPERATIONS.join(',')}`,
    `upload.statuses=${UPLOAD_STATUSES.join(',')}`,
    '',
  ].join('\n');
}

