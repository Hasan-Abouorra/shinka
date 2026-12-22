/**
 * Konfliktregeln je Tabelle (Anforderung R1, ADR 0005, ADR 0011). App und Server nutzen
 * dieselben Listen: Sie werden nach `contracts/generated` exportiert, und Tests im
 * Java-Backend prüfen, dass dessen Listen gleich sind.
 */
import { MAX_FUTURE_SKEW_MS } from './hlc';

export const SYNC_POLICIES = ['fields-lww', 'append-only', 'server-managed', 'local-only'] as const;

/**
 * - `fields-lww`: einfache Felder; je Feld gewinnt die letzte Änderung nach Feldstempel
 *   (hybride Uhr, dann Geräte-ID, E9). Eine Löschung gewinnt immer und hinterlässt einen
 *   Löschvermerk, gegen den kein späterer Upload ankommt (E13).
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
  note_links: 'fields-lww',
  languages: 'fields-lww',
  vocab_templates: 'fields-lww',
  vocab_entries: 'fields-lww',
  cards: 'fields-lww',
  card_states: 'local-only',
  review_logs: 'append-only',
  events: 'append-only',
  adaptations: 'fields-lww',
  upload_errors: 'server-managed',
  tombstones: 'server-managed',
  device_sync_states: 'server-managed',
  stamp_corrections: 'server-managed',
} as const satisfies Record<string, SyncPolicy>;

export type SyncTable = keyof typeof SYNC_TABLES;

/** Operationen der Upload-Queue, wie PowerSync sie liefert. */
export const UPLOAD_OPERATIONS = ['PUT', 'PATCH', 'DELETE'] as const;
export type UploadOperationType = (typeof UPLOAD_OPERATIONS)[number];

/**
 * Antwort des Servers je Operation. Abgelehnte Operationen blockieren die Queue
 * nicht: Der Server quittiert sie und legt den Grund in `upload_errors` ab.
 * - `APPLIED`: übernommen, ganz oder für einen Teil der Felder.
 * - `DUPLICATE`: Ereignis-ID oder fachlicher Schlüssel war schon bekannt; nichts geändert.
 * - `IGNORED_DELETED`: Änderung an einer gelöschten Zeile; die Löschung gewinnt.
 * - `IGNORED_STALE`: Jedes Feld war auf dem Server schon gleich alt oder neuer; nichts geändert.
 * - `REJECTED`: ungültig oder nicht erlaubt.
 */
export const UPLOAD_STATUSES = ['APPLIED', 'DUPLICATE', 'IGNORED_DELETED', 'IGNORED_STALE', 'REJECTED'] as const;
export type UploadStatus = (typeof UPLOAD_STATUSES)[number];

const ALLOWED_OPERATIONS: Readonly<Record<SyncPolicy, readonly UploadOperationType[]>> = {
  'fields-lww': ['PUT', 'PATCH', 'DELETE'],
  'append-only': ['PUT'],
  'server-managed': [],
  'local-only': [],
};

/**
 * Felder, die sich nur gemeinsam ändern und einen Stempel teilen (E9, E12). Sonst könnte
 * die feldweise Auflösung Tag und Zeitzone eines Termins von zwei Geräten mischen
 * oder eine Fitness-Nutzlast unter `lens = 'dev'` stellen.
 */
export const FIELD_GROUPS = {
  quests: { due: ['due_on', 'due_at', 'due_tz'], payload: ['lens', 'payload'] },
  quest_items: { payload: ['kind', 'payload'] },
} as const satisfies Partial<Record<SyncTable, Readonly<Record<string, readonly string[]>>>>;

/** Spalten ohne eigenen Stempel: Schlüssel, Besitz und Werte, die der Server pflegt. */
export const UNSTAMPED_FIELDS = ['id', 'user_id', 'field_versions', 'created_at', 'updated_at', 'payload_version'] as const;

/** Schlüssel in `field_versions` für einen Stempel, der für alle geschriebenen Felder gilt. */
export const ROW_STAMP_KEY = '*';

/** Unter welchem Schlüssel in `field_versions` der Stempel eines Feldes steht: Gruppe oder Feld. */
export function stampKeyOf(table: string, field: string): string {
  const groups: Readonly<Record<string, readonly string[]>> =
    (FIELD_GROUPS as Readonly<Record<string, Readonly<Record<string, readonly string[]>>>>)[table] ?? {};
  for (const [group, fields] of Object.entries(groups)) {
    if (fields.includes(field)) {
      return group;
    }
  }
  return field;
}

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

/** Operationen, Antworten und Stempelregeln des Upload-Protokolls als Textform für Java. */
export function syncProtocolAsProperties(): string {
  return [
    '# Generiert aus packages/core/src/sync-policy.ts und hlc.ts. Nicht von Hand ändern.',
    `upload.operations=${UPLOAD_OPERATIONS.join(',')}`,
    `upload.statuses=${UPLOAD_STATUSES.join(',')}`,
    `stamps.maxFutureSkewMs=${MAX_FUTURE_SKEW_MS}`,
    `stamps.rowKey=${ROW_STAMP_KEY}`,
    `stamps.unstampedFields=${UNSTAMPED_FIELDS.join(',')}`,
    '',
  ].join('\n');
}

/** Feldgruppen als Textform für Java: `tabelle.gruppe=feld,feld`, alphabetisch sortiert. */
export function fieldGroupsAsProperties(): string {
  const lines = Object.entries(FIELD_GROUPS)
    .flatMap(([table, groups]) =>
      Object.entries(groups as Readonly<Record<string, readonly string[]>>).map(
        ([group, fields]) => `${table}.${group}=${fields.join(',')}`,
      ),
    )
    .sort((a, b) => a.localeCompare(b, 'en'));
  return ['# Generiert aus packages/core/src/sync-policy.ts. Nicht von Hand ändern.', ...lines, ''].join('\n');
}

