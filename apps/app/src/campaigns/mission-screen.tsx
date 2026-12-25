import { parseWhen } from '@shinka/lenses';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { todayIn, useProfile } from '../account/profile';
import { messageOf } from '../account/text';
import { lensViewOf } from '../lens-views';
import { dayLabel, dueLabel, statusLabel } from '../quests/labels';
import type { QuestRow } from '../quests/rows';
import { useRowsState } from '../sync/hooks';
import type { SyncClient } from '../sync/sync-client';
import { Icon } from '../ui/icons';
import { Sigil } from '../ui/sigil';
import { colors } from '../ui/theme';
import { completeMission, deleteMission, moveMission, renameMission, reopenMission, setMissionEnd } from './actions';
import { lensOfCampaign, missionProgress, progressLine, QUESTS_OF_MISSION, ratioOf } from './data';
import { useCampaignData } from './hooks';
import { back, InlineTitle, ProgressBar } from './parts';
import { styles } from './styles';

/**
 * Eine Mission (ADR 0037, Punkt 6): Titel, Kampagne, Ende als Tag, Abschließen und Wieder öffnen, ihre Quests,
 * „Quest hinzufügen“ und „Löschen“. Ihre Quests bleiben beim Löschen erhalten.
 */
export function MissionScreen({ client, id }: { client: SyncClient; id: string }) {
  const data = useCampaignData(client);
  const profile = useProfile(client);
  const today = todayIn(profile.timeZone);
  const quests = useRowsState<QuestRow>(client.database, QUESTS_OF_MISSION, [id]);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [endText, setEndText] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const parsedEnd = useMemo(() => (endText.trim() === '' ? null : parseWhen(endText, today).day), [endText, today]);

  if (!data.loaded || !quests.loaded) {
    return <View style={styles.screen} />;
  }
  const mission = data.missions.find((candidate) => candidate.id === id && candidate.status !== 'archived');
  if (mission === undefined) {
    return (
      <View style={styles.screen}>
        <View style={styles.page}>
          <BackButton />
          <Text style={styles.muted} testID="mission-missing">
            Diese Mission gibt es nicht mehr.
          </Text>
        </View>
      </View>
    );
  }
  const campaign = data.campaigns.find((candidate) => candidate.id === mission.campaign_id) ?? null;
  const lens = campaign === null ? 'general' : lensOfCampaign(campaign);
  const progress = missionProgress(mission, data.counts);
  const done = mission.status === 'done';

  const run = async (action: () => Promise<string | null>) => {
    setBusy(true);
    try {
      setMessage(await action());
    } catch (thrown) {
      setMessage(`Das ging nicht: ${messageOf(thrown)}`);
    } finally {
      setBusy(false);
    }
  };

  const saveEnd = () => {
    if (parsedEnd === null || busy) {
      return;
    }
    void run(async () => {
      await setMissionEnd(client.writer, mission.id, parsedEnd);
      setEndText('');
      return null;
    });
  };

  return (
    <View style={styles.screen}>
      <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
        <BackButton />
        <View style={styles.headRow}>
          <Sigil lens={lens} size={44} />
          <View style={styles.headText}>
            <Text style={styles.small}>Mission</Text>
            <Text style={styles.strong} testID="mission-campaign">
              {campaign === null ? 'Ohne Kampagne' : campaign.title}
            </Text>
          </View>
        </View>

        <InlineTitle
          value={mission.title}
          testID="mission-title"
          label="Titel der Mission"
          onSave={(title) => run(async () => {
            await renameMission(client.writer, mission.id, title);
            return null;
          })}
        />

        <View style={styles.section}>
          <ProgressBar ratio={ratioOf(progress)} color={colors[lensViewOf(lens).color]} testID="mission-progress-bar" />
          <Text style={styles.body} testID="mission-progress">
            {done ? `Abgeschlossen · ${progressLine(progress)}` : progressLine(progress)}
          </Text>
          <View style={styles.wrap}>
            {done ? (
              <Pressable role="button" testID="mission-reopen" style={styles.secondary} onPress={() => void run(async () => {
                await reopenMission(client.writer, mission.id);
                return 'Wieder offen.';
              })}>
                <Text style={styles.secondaryText}>Wieder öffnen</Text>
              </Pressable>
            ) : (
              <Pressable role="button" testID="mission-complete" style={styles.primary} onPress={() => void run(async () => {
                await completeMission(client.writer, mission.id);
                return 'Mission abgeschlossen.';
              })}>
                <Text style={styles.primaryText}>Abschließen</Text>
              </Pressable>
            )}
          </View>
        </View>

        {message !== null && (
          <Text style={styles.message} testID="mission-message">
            {message}
          </Text>
        )}

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Quests</Text>
          {quests.rows.length === 0 ? (
            <Text style={styles.muted} testID="mission-quests-empty">
              Noch keine Quests in dieser Mission.
            </Text>
          ) : (
            <View style={styles.list}>
              {quests.rows.map((quest, index) => {
                const questDone = quest.status === 'done';
                const due = dueLabel(quest, today);
                return (
                  <Pressable
                    key={quest.id}
                    role="button"
                    testID={`mission-quest-${quest.id}`}
                    onPress={() => router.push({ pathname: '/quest/[id]', params: { id: quest.id } })}
                    style={[styles.listRow, index === quests.rows.length - 1 && styles.listRowLast]}
                  >
                    <Sigil lens={quest.lens} size={34} />
                    <View style={styles.listText}>
                      <Text style={[styles.listTitle, questDone && styles.listTitleDone]}>{quest.title}</Text>
                      <Text style={styles.muted}>{due === null ? statusLabel(quest.status) : `${statusLabel(quest.status)} · ${due}`}</Text>
                    </View>
                    <Icon name="chevron" color={colors.muted} size={18} />
                  </Pressable>
                );
              })}
            </View>
          )}
          <View style={styles.wrap}>
            <Pressable
              role="button"
              testID="mission-add-quest"
              style={styles.secondary}
              onPress={() => router.push({ pathname: '/capture', params: { mission: mission.id } })}
            >
              <Text style={styles.secondaryText}>Quest hinzufügen</Text>
            </Pressable>
          </View>
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Ende</Text>
          <Text style={styles.body} testID="mission-end">
            {mission.due_on === null ? 'Ohne Ende' : `bis ${dayLabel(mission.due_on, today)}`}
          </Text>
          <View style={styles.formRow}>
            <TextInput
              testID="mission-end-input"
              accessibilityLabel="Neues Ende"
              value={endText}
              onChangeText={setEndText}
              onSubmitEditing={saveEnd}
              placeholder="z. B. 31.3. oder nächsten Freitag"
              placeholderTextColor={colors.muted}
              style={styles.input}
            />
            <Pressable
              role="button"
              testID="mission-end-save"
              disabled={parsedEnd === null || busy}
              style={[styles.primary, (parsedEnd === null || busy) && styles.disabled]}
              onPress={saveEnd}
            >
              <Text style={styles.primaryText}>Setzen</Text>
            </Pressable>
          </View>
          {endText.trim() !== '' && (
            <Text style={styles.muted} testID="mission-end-preview">
              {parsedEnd === null ? 'Kein Tag erkannt.' : `Neu: bis ${dayLabel(parsedEnd, today)}`}
            </Text>
          )}
          {mission.due_on !== null && (
            <View style={styles.wrap}>
              <Pressable role="button" testID="mission-end-clear" style={styles.chip} onPress={() => void run(async () => {
                await setMissionEnd(client.writer, mission.id, null);
                return null;
              })}>
                <Text style={styles.chipText}>Ende entfernen</Text>
              </Pressable>
            </View>
          )}
        </View>

        {data.campaigns.length > 0 && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Kampagne</Text>
            <View style={styles.wrap} accessibilityRole="radiogroup" accessibilityLabel="Kampagne">
              {data.campaigns.map((candidate) => {
                const chosen = candidate.id === mission.campaign_id;
                return (
                  <Pressable
                    key={candidate.id}
                    role="radio"
                    aria-checked={chosen}
                    testID="mission-campaign-option"
                    disabled={busy}
                    onPress={() => {
                      if (!chosen) {
                        void run(async () => {
                          await moveMission(client.writer, mission.id, candidate.id);
                          return `Jetzt in „${candidate.title}“.`;
                        });
                      }
                    }}
                    style={[styles.chip, chosen && styles.chipSelected]}
                  >
                    <View style={[styles.chipDot, { backgroundColor: colors[lensViewOf(lensOfCampaign(candidate)).color] }]} />
                    <Text style={styles.chipText}>{candidate.title}</Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        )}

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Aufräumen</Text>
          <View style={styles.wrap}>
            {confirmDelete ? (
              <>
                <Pressable
                  role="button"
                  testID="mission-delete-confirm"
                  style={[styles.secondary, styles.danger]}
                  onPress={() => void run(async () => {
                    await deleteMission(client.writer, mission.id);
                    back();
                    return null;
                  })}
                >
                  <Text style={[styles.secondaryText, styles.dangerText]}>Endgültig löschen</Text>
                </Pressable>
                <Pressable role="button" testID="mission-delete-cancel" style={styles.secondary} onPress={() => setConfirmDelete(false)}>
                  <Text style={styles.secondaryText}>Abbrechen</Text>
                </Pressable>
              </>
            ) : (
              <Pressable role="button" testID="mission-delete" style={styles.secondary} onPress={() => setConfirmDelete(true)}>
                <Text style={[styles.secondaryText, styles.dangerText]}>Löschen</Text>
              </Pressable>
            )}
          </View>
          {confirmDelete && (
            <Text style={styles.muted} testID="mission-delete-hint">
              {quests.rows.length === 0
                ? 'Die Mission verschwindet auf allen Geräten.'
                : `Die Mission verschwindet auf allen Geräten. ${quests.rows.length === 1 ? 'Ihre Quest bleibt' : `Ihre ${quests.rows.length} Quests bleiben`}, nur ohne Mission.`}
            </Text>
          )}
        </View>
      </ScrollView>
    </View>
  );
}

function BackButton() {
  return (
    <Pressable role="button" accessibilityLabel="Zurück" testID="mission-back" style={styles.back} onPress={back}>
      <Icon name="back" color={colors.ink} />
      <Text style={styles.backText}>Zurück</Text>
    </Pressable>
  );
}
