import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { dueOf, dueToColumns } from '@shinka/core';
import { BOARD_STATUSES, MAX_TITLE_LENGTH, parseWhen, type BoardStatus } from '@shinka/lenses';
import { todayIn, useProfile } from '../account/profile';
import { useShowsXp } from '../account/preferences';
import { messageOf } from '../account/text';
import { AdaptationMarker } from '../adapt/parts';
import { assignQuest } from '../campaigns/actions';
import { missionOptions, missionPath } from '../campaigns/data';
import { useCampaignData } from '../campaigns/hooks';
import { MissionChips } from '../campaigns/parts';
import { lensViewOf } from '../lens-views';
import { FocusPanel } from '../focus/focus-panel';
import { DAILY_LANGUAGE_OF_QUEST } from '../languages/data';
import { DevLens } from '../lenses/dev/dev-lens';
import { FitnessLens } from '../lenses/fitness/fitness-lens';
import { KnowledgeLens } from '../lenses/knowledge/knowledge-lens';
import { RestBar } from '../lenses/fitness/rest-bar';
import { LanguageLens } from '../lenses/language/language-lens';
import { useRows, useRowsState } from '../sync/hooks';
import type { SyncClient } from '../sync/sync-client';
import { Icon } from '../ui/icons';
import { Sigil } from '../ui/sigil';
import { colors, fonts, scale, tint } from '../ui/theme';
import { archiveQuest, completeQuestRow, deleteQuest, moveQuestRow } from './actions';
import { BOARD_TITLES } from './board';
import { isRecurring } from './groups';
import { dayLabel, dueLabel, priorityLabel, recurrenceLabel } from './labels';
import { QUEST_COLUMNS, type QuestRow } from './rows';

interface ItemRow {
  readonly id: string;
  readonly kind: string;
  readonly done: number | null;
  readonly payload: string | null;
}

/**
 * Details einer Quest (Schritt 4, ADR 0020 und 0021): Kernfelder ändern, Status wählen, abhaken,
 * archivieren, löschen. Auf dem Smartphone ein eigener Screen, auf Tablet und Desktop rechts neben
 * Liste oder Board. `onClose` führt zurück, auch nach Archivieren und Löschen.
 */
export function QuestDetails({
  client,
  id,
  onClose,
  embedded = false,
}: {
  client: SyncClient;
  id: string;
  onClose: () => void;
  embedded?: boolean;
}) {
  const profile = useProfile(client);
  const showsXp = useShowsXp();
  const today = todayIn(profile.timeZone);
  const { rows, loaded } = useRowsState<QuestRow>(client.database, `SELECT ${QUEST_COLUMNS} FROM quests WHERE id = ?`, [id]);
  const items = useRows<ItemRow>(client.database, 'SELECT id, kind, done, payload FROM quest_items WHERE quest_id = ? ORDER BY position', [id]);
  // Die tägliche Quest einer Sprache hakt sich selbst ab, sobald das Tagespensum geschafft ist (ADR 0024).
  const dailyOf = useRows<{ id: string }>(client.database, DAILY_LANGUAGE_OF_QUEST, [id]);
  const quest = rows[0];
  const campaignData = useCampaignData(client);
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

  if (!loaded) {
    return <View style={styles.screen} />;
  }
  if (quest === undefined) {
    return (
      <View style={styles.screen}>
        <View style={styles.page}>
          <CloseButton embedded={embedded} onClose={onClose} />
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
  const fitness = quest.lens === 'fitness';
  const dev = quest.lens === 'dev';
  const language = quest.lens === 'language';
  const knowledge = quest.lens === 'knowledge';
  const focusPanel = <FocusPanel client={client} quest={quest} timeZone={profile.timeZone} color={colors[view.color]} />;
  // Kampagne und Mission über dem Titel, die Wahl der Mission weiter unten (ADR 0037, Punkt 8).
  const path = missionPath(quest.mission_id, campaignData.missions, campaignData.campaigns);
  const missions = missionOptions(campaignData.missions, campaignData.campaigns, path?.mission.id ?? null);

  return (
    <View style={styles.screen}>
      <ScrollView
        style={styles.fill}
        contentContainerStyle={[styles.page, embedded && styles.pageEmbedded]}
        keyboardShouldPersistTaps="handled"
        testID={embedded ? 'details-pane' : undefined}
      >
        <CloseButton embedded={embedded} onClose={onClose} />
        <View style={styles.lensRow}>
          <Sigil lens={quest.lens} size={44} />
          <View>
            <Text style={styles.small}>Bereich</Text>
            <Text style={styles.lensName} testID="detail-lens">
              {view.label}
            </Text>
          </View>
        </View>

        {path !== null && (
          <Pressable
            role="link"
            testID="detail-mission-path"
            accessibilityLabel={`Mission ${path.mission.title} öffnen`}
            onPress={() => router.push({ pathname: '/missions/[id]', params: { id: path.mission.id } })}
            style={styles.path}
          >
            <Text style={styles.pathText} numberOfLines={2}>
              {path.campaign === null ? 'Ohne Kampagne' : path.campaign.title} · Mission {path.mission.title}
            </Text>
            <Icon name="chevron" color={colors.muted} size={16} />
          </Pressable>
        )}

        <TitleField client={client} quest={quest} />

        {fitness && <FitnessLens client={client} quest={quest} timeZone={profile.timeZone} />}
        {language && <LanguageLens client={client} quest={quest} timeZone={profile.timeZone} />}
        {knowledge && <KnowledgeLens client={client} quest={quest} timeZone={profile.timeZone} />}

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Status</Text>
          {archived ? (
            <Text style={styles.status} testID="detail-status">
              Archiviert
            </Text>
          ) : isRecurring(quest) && dailyOf.length > 0 ? (
            <Text style={styles.status} testID="detail-status">
              Täglich · hakt sich ab, sobald das Tagespensum geschafft ist
            </Text>
          ) : isRecurring(quest) ? (
            <View style={styles.statusRow}>
              <Text style={styles.status} testID="detail-status">
                Wiederkehrend
              </Text>
              <Pressable role="button" testID="detail-complete" style={styles.primary} onPress={() => void run(async () => {
                const completion = await completeQuestRow(client, quest, { now: new Date().toISOString(), timeZone: profile.timeZone });
                return 'due_on' in completion.changes && completion.changes.due_on !== null
                  ? `Erledigt. Nächster Termin ${dayLabel(completion.changes.due_on, today)}.`
                  : 'Erledigt.';
              })}>
                <Text style={styles.primaryText}>Erledigt</Text>
              </Pressable>
            </View>
          ) : (
            <Stages
              current={quest.status}
              color={colors[view.color]}
              onPick={(status) => void run(async () => {
                const move = await moveQuestRow(client, quest, status, { now: new Date().toISOString(), timeZone: profile.timeZone });
                if (move === null) {
                  return null;
                }
                return move.event !== null ? 'Erledigt.' : done ? `Wieder offen: ${BOARD_TITLES[status]}.` : null;
              })}
            />
          )}
        </View>
        {message !== null && (
          <Text style={styles.message} testID="detail-message">
            {message}
          </Text>
        )}

        {dev && focusPanel}
        {dev && <DevLens client={client} quest={quest} timeZone={profile.timeZone} />}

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

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Mission</Text>
          {missions.length === 0 ? (
            <Text style={styles.muted} testID="detail-mission-empty">
              Noch keine Mission. Missionen legst du in einer Kampagne oben in Quests an.
            </Text>
          ) : (
            <MissionChips
              options={missions}
              selected={path?.mission.id ?? null}
              testPrefix="detail-mission"
              onPick={(missionId) => void run(async () => {
                await assignQuest(client.writer, quest.id, missionId);
                return null;
              })}
            />
          )}
        </View>

        {!fitness && !dev && !knowledge && items.length > 0 && <Items items={items} />}

        {!dev && focusPanel}

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Aufräumen</Text>
          <View style={styles.wrap}>
            {!archived && (
              <Pressable role="button" testID="detail-archive" style={styles.secondary} onPress={() => void run(async () => {
                await archiveQuest(client.writer, quest.id);
                onClose();
                return null;
              })}>
                <Text style={styles.secondaryText}>Archivieren</Text>
              </Pressable>
            )}
            {confirmDelete ? (
              <>
                <Pressable role="button" testID="detail-delete-confirm" style={[styles.secondary, styles.danger]} onPress={() => void run(async () => {
                  await deleteQuest(client.writer, quest.id);
                  onClose();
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
            <Text style={styles.muted}>
              Die Quest verschwindet auf allen Geräten. Erledigte Termine bleiben im Verlauf{showsXp ? ' und behalten ihre XP' : ''}.
            </Text>
          )}
        </View>
      </ScrollView>
      {fitness && <RestBar questId={quest.id} />}
    </View>
  );
}

function CloseButton({ embedded, onClose }: { embedded: boolean; onClose: () => void }) {
  if (embedded) {
    return (
      <Pressable role="button" accessibilityLabel="Details schließen" testID="detail-close" style={styles.close} onPress={onClose}>
        <Icon name="close" color={colors.ink} />
      </Pressable>
    );
  }
  return (
    // Die Details öffnen sich aus der Liste und von Home (ADR 0027); „Zurück“ führt dorthin, woher sie kamen.
    <Pressable role="button" accessibilityLabel="Zurück" testID="detail-back" style={styles.back} onPress={onClose}>
      <Icon name="back" color={colors.ink} />
      <Text style={styles.backText}>Zurück</Text>
    </Pressable>
  );
}

/**
 * Spalten des Boards als Stufen wie in der Lens „Development“ des Prototyps. „Fertig“ hakt ab;
 * aus „Fertig“ heraus öffnet die Quest wieder (ADR 0021).
 */
function Stages({ current, color, onPick }: { current: string; color: string; onPick: (status: BoardStatus) => void }) {
  const index = BOARD_STATUSES.indexOf(current as BoardStatus);
  return (
    <View style={styles.stages} accessibilityRole="radiogroup" accessibilityLabel="Status">
      {BOARD_STATUSES.map((status, position) => {
        const selected = status === current;
        return (
          <Pressable
            key={status}
            role="radio"
            aria-checked={selected}
            testID={`detail-stage-${status}`}
            style={({ pressed }) => [styles.stage, pressed && styles.stagePressed]}
            onPress={() => onPick(status)}
          >
            <View style={[styles.stageBar, { backgroundColor: position <= index ? color : colors.surface2 }, selected && styles.stageBarSelected]} />
            <Text style={[styles.stageText, selected && styles.stageTextSelected]}>{BOARD_TITLES[status]}</Text>
          </Pressable>
        );
      })}
    </View>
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
      {/* Wiederholung und Termin kann eine Anpassung ändern; hier steht, warum (ADR 0033, Punkt 11). */}
      <AdaptationMarker client={client} target={quest.id} timeZone={timeZone} />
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
      <Text style={styles.muted}>Abhaken lässt sich das in der Ansicht der Lens; für diesen Bereich kommt sie mit einem späteren Roadmap-Schritt.</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  fill: {
    flex: 1,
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
  pageEmbedded: {
    paddingTop: 20,
    maxWidth: 720,
  },
  close: {
    width: 44,
    height: 44,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'flex-end',
  },
  stages: {
    flexDirection: 'row',
    gap: 8,
  },
  stage: {
    flex: 1,
    minHeight: 44,
    gap: 7,
    paddingTop: 4,
    borderRadius: 8,
  },
  stagePressed: {
    opacity: 0.7,
  },
  stageBar: {
    height: 4,
    borderRadius: 2,
  },
  stageBarSelected: {
    shadowColor: colors.system,
    shadowOpacity: 0.8,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 0 },
  },
  stageText: {
    color: colors.muted,
    fontFamily: fonts.regular,
    fontSize: 13,
  },
  stageTextSelected: {
    color: colors.ink,
    fontFamily: fonts.bold,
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
  path: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    minHeight: 32,
    alignSelf: 'flex-start',
  },
  pathText: {
    flexShrink: 1,
    color: colors.muted,
    fontFamily: fonts.medium,
    fontSize: 13,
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
