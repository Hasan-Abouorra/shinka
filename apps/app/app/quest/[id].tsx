import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { dueOf, dueToColumns } from '@shinka/core';
import { MAX_TITLE_LENGTH, parseWhen } from '@shinka/lenses';
import { useAccount } from '../../src/account/account';
import { todayIn, useProfile } from '../../src/account/profile';
import { messageOf } from '../../src/account/text';
import { lensViewOf } from '../../src/lens-views';
import { archiveQuest, completeQuestRow, deleteQuest, reopenQuest } from '../../src/quests/actions';
import { dayLabel, dueLabel, priorityLabel, recurrenceLabel } from '../../src/quests/labels';
import { QUEST_COLUMNS, type QuestRow } from '../../src/quests/rows';
import { useRows } from '../../src/sync/hooks';
import type { SyncClient } from '../../src/sync/sync-client';
import { Icon } from '../../src/ui/icons';
import { Sigil } from '../../src/ui/sigil';
import { colors, fonts, scale, tint } from '../../src/ui/theme';

interface ItemRow {
  readonly id: string;
  readonly kind: string;
  readonly done: number | null;
  readonly payload: string | null;
}

/**
 * Details einer Quest (Schritt 4, Teil 1): Kernfelder ändern, abhaken, archivieren, löschen. Die
 * Ansichten der Lenses folgen mit den Schritten 5 und 6; auf dem Desktop stehen Liste und Details
 * mit Teil 2 nebeneinander.
 */
export default function QuestScreen() {
  const account = useAccount();
  const { id } = useLocalSearchParams<{ id: string }>();
  if (account.client === null || typeof id !== 'string') {
    return <View style={styles.screen} />;
  }
  return <Details client={account.client} id={id} />;
}

function back() {
  if (router.canGoBack()) {
    router.back();
  } else {
    router.replace('/quests');
  }
}

function Details({ client, id }: { client: SyncClient; id: string }) {
  const profile = useProfile(client);
  const today = todayIn(profile.timeZone);
  const rows = useRows<QuestRow>(client.database, `SELECT ${QUEST_COLUMNS} FROM quests WHERE id = ?`, [id]);
  const items = useRows<ItemRow>(client.database, 'SELECT id, kind, done, payload FROM quest_items WHERE quest_id = ? ORDER BY position', [id]);
  const quest = rows[0];
  const [message, setMessage] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const run = async (action: () => Promise<string | null>) => {
    try {
      const done = await action();
      setMessage(done);
    } catch (thrown) {
      setMessage(`Das ging nicht: ${messageOf(thrown)}`);
    }
  };

  if (quest === undefined) {
    return (
      <View style={styles.screen}>
        <View style={styles.page}>
          <BackButton />
          <Text style={styles.muted} testID="detail-missing">
            Diese Quest gibt es nicht mehr.
          </Text>
        </View>
      </View>
    );
  }

  const view = lensViewOf(quest.lens);
  const done = quest.status === 'done';
  const archived = quest.status === 'archived';

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
      <BackButton />
      <View style={styles.lensRow}>
        <Sigil lens={quest.lens} size={44} />
        <View>
          <Text style={styles.small}>Bereich</Text>
          <Text style={styles.lensName} testID="detail-lens">
            {view.label}
          </Text>
        </View>
      </View>

      <TitleField client={client} quest={quest} />

      <View style={styles.statusRow}>
        <Text style={[styles.status, done && { color: colors.positive }]} testID="detail-status">
          {archived ? 'Archiviert' : done ? 'Erledigt' : 'Offen'}
        </Text>
        {!archived &&
          (done ? (
            <Pressable role="button" testID="detail-reopen" style={styles.secondary} onPress={() => void run(async () => {
              await reopenQuest(client.writer, quest.id);
              return 'Wieder offen.';
            })}>
              <Text style={styles.secondaryText}>Wieder öffnen</Text>
            </Pressable>
          ) : (
            <Pressable role="button" testID="detail-complete" style={styles.primary} onPress={() => void run(async () => {
              const completion = await completeQuestRow(client.writer, quest, { now: new Date().toISOString(), timeZone: profile.timeZone });
              return 'due_on' in completion.changes && completion.changes.due_on !== null
                ? `Erledigt. Nächster Termin ${dayLabel(completion.changes.due_on, today)}.`
                : 'Erledigt.';
            })}>
              <Text style={styles.primaryText}>Erledigt</Text>
            </Pressable>
          ))}
      </View>
      {message !== null && (
        <Text style={styles.message} testID="detail-message">
          {message}
        </Text>
      )}

      <DueField client={client} quest={quest} today={today} timeZone={profile.timeZone} />

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Priorität</Text>
        <View style={styles.wrap} accessibilityRole="radiogroup">
          {[0, 1, 2, 3].map((value) => {
            const selected = quest.priority === value;
            return (
              <Pressable
                key={value}
                role="radio"
                aria-checked={selected}
                testID={`detail-priority-${value}`}
                style={[styles.chip, selected && styles.chipSelected]}
                onPress={() => void run(async () => {
                  await client.writer.update('quests', quest.id, { priority: value });
                  return null;
                })}
              >
                <Text style={styles.chipText}>{priorityLabel(value) ?? 'Keine'}</Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      {items.length > 0 && <Items items={items} />}

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Aufräumen</Text>
        <View style={styles.wrap}>
          {!archived && (
            <Pressable role="button" testID="detail-archive" style={styles.secondary} onPress={() => void run(async () => {
              await archiveQuest(client.writer, quest.id);
              back();
              return null;
            })}>
              <Text style={styles.secondaryText}>Archivieren</Text>
            </Pressable>
          )}
          {confirmDelete ? (
            <>
              <Pressable role="button" testID="detail-delete-confirm" style={[styles.secondary, styles.danger]} onPress={() => void run(async () => {
                await deleteQuest(client.writer, quest.id);
                back();
                return null;
              })}>
                <Text style={[styles.secondaryText, { color: colors.critical }]}>Endgültig löschen</Text>
              </Pressable>
              <Pressable role="button" testID="detail-delete-cancel" style={styles.secondary} onPress={() => setConfirmDelete(false)}>
                <Text style={styles.secondaryText}>Abbrechen</Text>
              </Pressable>
            </>
          ) : (
            <Pressable role="button" testID="detail-delete" style={styles.secondary} onPress={() => setConfirmDelete(true)}>
              <Text style={[styles.secondaryText, { color: colors.critical }]}>Löschen</Text>
            </Pressable>
          )}
        </View>
        {confirmDelete && (
          <Text style={styles.muted}>Die Quest verschwindet auf allen Geräten. Erledigte Termine bleiben im Verlauf und behalten ihre XP.</Text>
        )}
      </View>
    </ScrollView>
  );
}

function BackButton() {
  return (
    <Pressable role="button" accessibilityLabel="Zurück zu den Quests" testID="detail-back" style={styles.back} onPress={back}>
      <Icon name="back" color={colors.ink} />
      <Text style={styles.backText}>Quests</Text>
    </Pressable>
  );
}

function TitleField({ client, quest }: { client: SyncClient; quest: QuestRow }) {
  // Solange hier niemand tippt, zeigt das Feld den gespeicherten Titel, auch wenn ein anderes Gerät ihn ändert.
  const [draft, setDraft] = useState<string | null>(null);

  const save = async () => {
    const trimmed = Array.from((draft ?? quest.title).trim()).slice(0, MAX_TITLE_LENGTH).join('');
    setDraft(null);
    if (trimmed !== '' && trimmed !== quest.title) {
      await client.writer.update('quests', quest.id, { title: trimmed });
    }
  };

  return (
    <TextInput
      testID="detail-title"
      accessibilityLabel="Titel"
      value={draft ?? quest.title}
      multiline
      onFocus={() => setDraft(quest.title)}
      onChangeText={setDraft}
      onBlur={() => void save()}
      onSubmitEditing={() => void save()}
      blurOnSubmit
      style={styles.title}
    />
  );
}

/**
 * Termin und Wiederholung ändern mit derselben Erkennung wie die Schnellerfassung: „morgen 18 Uhr“,
 * „jeden Montag“, „31.12.“. Ganztägig oder Termin ergibt sich mit der Zone des Profils (ADR 0014).
 */
function DueField({ client, quest, today, timeZone }: { client: SyncClient; quest: QuestRow; today: string; timeZone: string }) {
  const [text, setText] = useState('');
  const parsed = useMemo(() => (text.trim() === '' ? null : parseWhen(text, today)), [text, today]);
  const current = dueLabel(quest, today);
  const recurrence = recurrenceLabel(quest.recurrence_rule);
  const preview =
    parsed === null || parsed.day === null
      ? null
      : `${parsed.time === null ? dayLabel(parsed.day, today) : `${dayLabel(parsed.day, today)}, ${parsed.time}`}${
          parsed.recurrence === null ? '' : `, ${recurrenceLabel(parsed.recurrence)}`
        }`;

  const save = async () => {
    if (parsed === null || parsed.day === null) {
      return;
    }
    const columns = dueToColumns(dueOf(parsed.day, parsed.time, timeZone));
    await client.writer.update('quests', quest.id, { ...columns, ...(parsed.recurrence === null ? {} : { recurrence_rule: parsed.recurrence }) });
    setText('');
  };

  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>Termin</Text>
      <Text style={styles.body} testID="detail-due">
        {current === null ? 'Ohne Termin' : current}
        {recurrence === null ? '' : ` · ${recurrence}`}
      </Text>
      <View style={styles.formRow}>
        <TextInput
          testID="detail-due-input"
          accessibilityLabel="Neuer Termin"
          value={text}
          onChangeText={setText}
          onSubmitEditing={() => void save()}
          placeholder="z. B. morgen 18 Uhr oder jeden Montag"
          placeholderTextColor={colors.muted}
          style={styles.input}
        />
        <Pressable
          role="button"
          testID="detail-due-save"
          disabled={preview === null}
          style={[styles.primary, preview === null && styles.disabled]}
          onPress={() => void save()}
        >
          <Text style={styles.primaryText}>Setzen</Text>
        </Pressable>
      </View>
      {text.trim() !== '' && (
        <Text style={styles.muted} testID="detail-due-preview">
          {preview === null ? 'Kein Termin erkannt.' : `Neu: ${preview}`}
        </Text>
      )}
      <View style={styles.wrap}>
        {current !== null && (
          <Pressable
            role="button"
            testID="detail-due-clear"
            style={styles.chip}
            onPress={() => void client.writer.update('quests', quest.id, { due_on: null, due_at: null, due_tz: null })}
          >
            <Text style={styles.chipText}>Termin entfernen</Text>
          </Pressable>
        )}
        {recurrence !== null && (
          <Pressable
            role="button"
            testID="detail-recurrence-clear"
            style={styles.chip}
            onPress={() => void client.writer.update('quests', quest.id, { recurrence_rule: null })}
          >
            <Text style={styles.chipText}>Nicht mehr wiederholen</Text>
          </Pressable>
        )}
      </View>
    </View>
  );
}

function payloadOf(raw: string | null): Record<string, unknown> {
  try {
    const value = JSON.parse(raw ?? '{}') as unknown;
    return typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

function Items({ items }: { items: readonly ItemRow[] }) {
  const lines = items.map((item) => {
    const payload = payloadOf(item.payload);
    if (item.kind === 'set') {
      const weight = typeof payload.weightKg === 'number' ? ` mit ${payload.weightKg.toLocaleString('de-DE')} kg` : '';
      return `${String(payload.exercise ?? 'Satz')}: ${String(payload.reps ?? '?')} Wiederholungen${weight}`;
    }
    return typeof payload.title === 'string' ? payload.title : item.kind;
  });
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>Elemente</Text>
      <View style={styles.items}>
        {lines.map((line, index) => (
          <Text key={items[index]!.id} style={[styles.body, items[index]!.done === 1 && styles.itemDone]} testID={`detail-item-${index}`}>
            {index + 1}. {line}
          </Text>
        ))}
      </View>
      <Text style={styles.muted}>Abhaken lassen sich Sätze und Schritte in der Ansicht der Lens; sie kommt mit Roadmap-Schritt 5.</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  page: {
    padding: 20,
    paddingTop: 48,
    paddingBottom: 48,
    gap: 18,
    maxWidth: 640,
    width: '100%',
    alignSelf: 'center',
  },
  back: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    minHeight: 44,
    alignSelf: 'flex-start',
  },
  backText: {
    color: colors.ink,
    fontFamily: fonts.medium,
    fontSize: 15,
  },
  lensRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  small: {
    color: colors.muted,
    fontFamily: fonts.regular,
    fontSize: 12,
  },
  lensName: {
    color: colors.ink,
    fontFamily: fonts.bold,
    fontSize: 15,
  },
  title: {
    color: colors.ink,
    fontFamily: fonts.heavy,
    fontSize: scale[5],
    lineHeight: 32,
    paddingVertical: 6,
    paddingHorizontal: 0,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  status: {
    color: colors.ink,
    fontFamily: fonts.bold,
    fontSize: 15,
    flex: 1,
  },
  message: {
    color: colors.ink,
    fontFamily: fonts.regular,
    fontSize: 14,
    padding: 10,
    borderRadius: 12,
    backgroundColor: tint(colors.system, 0.12),
  },
  section: {
    gap: 8,
  },
  sectionTitle: {
    color: colors.muted,
    fontFamily: fonts.medium,
    fontSize: 13,
  },
  body: {
    color: colors.ink,
    fontFamily: fonts.regular,
    fontSize: 15,
    lineHeight: 22,
  },
  muted: {
    color: colors.muted,
    fontFamily: fonts.regular,
    fontSize: 13,
    lineHeight: 19,
  },
  formRow: {
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
  },
  input: {
    flex: 1,
    // Ohne minWidth 0 behält das Eingabefeld im Browser seine Standardbreite und schiebt „Setzen“ aus dem Bild.
    minWidth: 0,
    minHeight: 44,
    paddingHorizontal: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
    color: colors.ink,
    fontFamily: fonts.regular,
    fontSize: 16,
  },
  wrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  chip: {
    minHeight: 40,
    paddingHorizontal: 14,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.line,
    justifyContent: 'center',
  },
  chipSelected: {
    borderColor: colors.ink,
    backgroundColor: colors.surface2,
  },
  chipText: {
    color: colors.ink,
    fontFamily: fonts.medium,
    fontSize: 13,
  },
  primary: {
    minHeight: 44,
    paddingHorizontal: 16,
    borderRadius: 12,
    backgroundColor: colors.button,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryText: {
    color: colors.buttonText,
    fontFamily: fonts.bold,
    fontSize: 15,
  },
  secondary: {
    minHeight: 44,
    paddingHorizontal: 16,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.line,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryText: {
    color: colors.ink,
    fontFamily: fonts.medium,
    fontSize: 15,
  },
  danger: {
    borderColor: colors.critical,
  },
  disabled: {
    opacity: 0.4,
  },
  items: {
    gap: 4,
    padding: 12,
    borderRadius: 14,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
  },
  itemDone: {
    color: colors.muted,
    textDecorationLine: 'line-through',
  },
});
