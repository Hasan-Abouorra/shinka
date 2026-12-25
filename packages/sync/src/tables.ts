/**
 * Verteilte Tabellen und ihre Spalten auf dem Gerät (ADR 0005 und 0018).
 *
 * PowerSync legt jede Spalte in SQLite als Text oder Ganzzahl ab. Die Art sagt, wie das Schreiben
 * und der Upload sie übersetzen: JSON-Spalten liegen als Text und gehen als Objekt an die API,
 * Wahrheitswerte liegen als 0 oder 1 und gehen als `false` oder `true` hinaus. Die Spalte `id`
 * legt PowerSync selbst an. Ein Test hält die Liste gleich mit der Migration, den Sync Streams
 * und der Publikation für PowerSync.
 */
export type ColumnKind = 'text' | 'integer' | 'json' | 'boolean';

export const SYNCED_TABLES = {
  profiles: {
    user_id: 'text',
    display_name: 'text',
    timezone: 'text',
    app_locale: 'text',
    settings: 'json',
    home_layout: 'json',
    // V6 (ADR 0030): Welt, Intensität und Wochenziel, je eine eigene Spalte.
    world: 'text',
    intensity: 'text',
    weekly_target: 'integer',
    // V7 (ADR 0033): wie die App sich anpasst.
    adaptation_mode: 'text',
    // V8 (ADR 0036): XP in Meldungen bei „Dezent“.
    xp_toasts: 'boolean',
    // V10 (ADR 0040): gewählter Titel und gewähltes Lichtmotiv.
    title_key: 'text',
    light_key: 'text',
    // V11 (ADR 0041): Antwort auf den Kaltstart.
    onboarding: 'text',
    field_versions: 'json',
    created_at: 'text',
    updated_at: 'text',
  },
  devices: {
    user_id: 'text',
    platform: 'text',
    push_token: 'text',
    field_versions: 'json',
    created_at: 'text',
    updated_at: 'text',
  },
  campaigns: {
    user_id: 'text',
    title: 'text',
    stat: 'text',
    // V9 (ADR 0038): messbares Ziel als ein Feld, Abschluss als Status.
    goal: 'json',
    status: 'text',
    field_versions: 'json',
    created_at: 'text',
    updated_at: 'text',
  },
  missions: {
    user_id: 'text',
    campaign_id: 'text',
    title: 'text',
    status: 'text',
    due_on: 'text',
    field_versions: 'json',
    created_at: 'text',
    updated_at: 'text',
  },
  quests: {
    user_id: 'text',
    mission_id: 'text',
    title: 'text',
    lens: 'text',
    status: 'text',
    priority: 'integer',
    due_on: 'text',
    due_at: 'text',
    due_tz: 'text',
    recurrence_rule: 'text',
    tags: 'json',
    payload: 'json',
    payload_version: 'integer',
    field_versions: 'json',
    created_at: 'text',
    updated_at: 'text',
  },
  quest_items: {
    user_id: 'text',
    quest_id: 'text',
    kind: 'text',
    position: 'integer',
    done: 'boolean',
    payload: 'json',
    payload_version: 'integer',
    field_versions: 'json',
    created_at: 'text',
    updated_at: 'text',
  },
  notes: {
    user_id: 'text',
    quest_id: 'text',
    source_item_id: 'text',
    body: 'text',
    page: 'text',
    // Wissens-Lens (V4, ADR 0025)
    tags: 'json',
    field_versions: 'json',
    created_at: 'text',
    updated_at: 'text',
  },
  // Verknüpfung einer Erkenntnis mit einer anderen Erkenntnis oder einer Zeile in quest_items (V4, ADR 0025).
  note_links: {
    user_id: 'text',
    note_id: 'text',
    target_note_id: 'text',
    target_item_id: 'text',
    field_versions: 'json',
    created_at: 'text',
    updated_at: 'text',
  },
  events: {
    user_id: 'text',
    type: 'text',
    occurred_at: 'text',
    local_day: 'text',
    dedup_key: 'text',
    payload: 'json',
    received_at: 'text',
  },
  // Sprachmodul (V3, ADR 0024)
  languages: {
    user_id: 'text',
    name: 'text',
    code: 'text',
    base_language: 'text',
    new_cards_per_day: 'integer',
    desired_retention: 'integer',
    ignore_marks: 'boolean',
    daily_quest_id: 'text',
    field_versions: 'json',
    created_at: 'text',
    updated_at: 'text',
  },
  vocab_templates: {
    user_id: 'text',
    language_id: 'text',
    payload: 'json',
    payload_version: 'integer',
    field_versions: 'json',
    created_at: 'text',
    updated_at: 'text',
  },
  vocab_entries: {
    user_id: 'text',
    language_id: 'text',
    template_id: 'text',
    payload: 'json',
    payload_version: 'integer',
    tags: 'json',
    field_versions: 'json',
    created_at: 'text',
    updated_at: 'text',
  },
  cards: {
    user_id: 'text',
    entry_id: 'text',
    direction: 'text',
    field_versions: 'json',
    created_at: 'text',
    updated_at: 'text',
  },
  review_logs: {
    user_id: 'text',
    card_id: 'text',
    rating: 'integer',
    method: 'text',
    reviewed_at: 'text',
    local_day: 'text',
    duration_ms: 'integer',
    received_at: 'text',
  },
  // Anpassungs-Log (V7, ADR 0033).
  adaptations: {
    user_id: 'text',
    rule: 'text',
    target: 'text',
    status: 'text',
    title: 'text',
    reason: 'text',
    basis: 'json',
    change: 'json',
    pinned: 'boolean',
    decided_at: 'text',
    field_versions: 'json',
    created_at: 'text',
    updated_at: 'text',
  },
} as const satisfies Record<string, Record<string, ColumnKind>>;

export type SyncedTable = keyof typeof SYNCED_TABLES;

export function isSyncedTable(table: string): table is SyncedTable {
  return Object.hasOwn(SYNCED_TABLES, table);
}

export function columnsOf(table: SyncedTable): Readonly<Record<string, ColumnKind>> {
  return SYNCED_TABLES[table];
}

/** Übersetzt einen Wert der App in die Form, die SQLite ablegt. */
export function toStored(kind: ColumnKind, value: unknown): unknown {
  if (value === null || value === undefined) {
    return null;
  }
  switch (kind) {
    case 'json':
      return typeof value === 'string' ? value : JSON.stringify(value);
    case 'boolean':
      return value === true || value === 1 ? 1 : 0;
    default:
      return value;
  }
}

/** Übersetzt einen Wert aus SQLite in die Form, die die API erwartet. */
export function fromStored(kind: ColumnKind, value: unknown): unknown {
  if (value === null || value === undefined) {
    return null;
  }
  switch (kind) {
    case 'json':
      return typeof value === 'string' ? (JSON.parse(value) as unknown) : value;
    case 'boolean':
      return value === 1 || value === true || value === '1';
    default:
      return value;
  }
}
