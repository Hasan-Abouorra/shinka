import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { todayIn, useProfile } from '../account/profile';
import { messageOf } from '../account/text';
import { lensViewOf } from '../lens-views';
import type { SyncClient } from '../sync/sync-client';
import { Icon } from '../ui/icons';
import { Sigil } from '../ui/sigil';
import { colors } from '../ui/theme';
import { createMission, deleteCampaign, renameCampaign, setCampaignStat } from './actions';
import {
  campaignProgress,
  lensOfCampaign,
  missionLine,
  missionProgress,
  missionsOf,
  orphanMissions,
  progressLine,
  ratioOf,
  statOf,
  titleOf,
} from './data';
import { useCampaignData } from './hooks';
import { AreaChips, back, InlineTitle, ProgressBar } from './parts';
import { styles } from './styles';

/** Kennung der Sammelseite für Missionen ohne Kampagne (ADR 0037, Punkt 12). */
export const NO_CAMPAIGN = 'none';

/**
 * Eine Kampagne (ADR 0037, Punkt 5): Titel und Bereich, Fortschritt, Missionen und „Neue Mission“, „Löschen“.
 * Mit {@link NO_CAMPAIGN} zeigt derselbe Screen die Missionen ohne Kampagne, ohne Titel, Bereich und Löschen.
 */
export function CampaignScreen({ client, id }: { client: SyncClient; id: string }) {
  const data = useCampaignData(client);
  const profile = useProfile(client);
  const today = todayIn(profile.timeZone);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [missionTitle, setMissionTitle] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);

  if (!data.loaded) {
    return <View style={styles.screen} />;
  }
  const none = id === NO_CAMPAIGN;
  const campaign = none ? null : (data.campaigns.find((candidate) => candidate.id === id) ?? null);
  if (!none && campaign === null) {
    return (
      <View style={styles.screen}>
        <View style={styles.page}>
          <BackButton />
          <Text style={styles.muted} testID="campaign-missing">
            Diese Kampagne gibt es nicht mehr.
          </Text>
        </View>
      </View>
    );
  }

  const missions = campaign === null ? orphanMissions(data.missions, data.campaigns) : missionsOf(campaign.id, data.missions);
  const progress = campaignProgress(missions, data.counts);
  const lens = campaign === null ? 'general' : lensOfCampaign(campaign);
  const view = lensViewOf(lens);
  const newTitle = titleOf(missionTitle);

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

  const addMission = () => {
    if (campaign === null || newTitle === null || busy) {
      return;
    }
    void run(async () => {
      await createMission(client.writer, campaign.id, newTitle);
      setMissionTitle('');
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
            <Text style={styles.small}>Kampagne</Text>
            <Text style={styles.strong} testID="campaign-area">
              {campaign === null ? 'Ohne Bereich' : view.label}
            </Text>
          </View>
        </View>

        {campaign === null ? (
          <>
            <Text style={styles.title} accessibilityRole="header">
              Ohne Kampagne
            </Text>
            <Text style={styles.muted}>
              Diese Missionen haben keine Kampagne mehr: Ein anderes Gerät hat sie gelöscht, während hier eine Mission dazukam.
              Öffne eine Mission, um sie in eine Kampagne zu verschieben.
            </Text>
          </>
        ) : (
          <InlineTitle
            value={campaign.title}
            testID="campaign-title"
            label="Ziel der Kampagne"
            onSave={(title) => run(async () => {
              await renameCampaign(client.writer, campaign.id, title);
              return null;
            })}
          />
        )}

        <View style={styles.section}>
          <ProgressBar ratio={ratioOf(progress)} color={colors[view.color]} testID="campaign-progress-bar" />
          <Text style={styles.body} testID="campaign-progress">
            {progressLine(progress)}
          </Text>
        </View>

        {message !== null && (
          <Text style={styles.message} testID="campaign-message">
            {message}
          </Text>
        )}

        {campaign !== null && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Bereich</Text>
            <AreaChips
              value={statOf(campaign.stat)}
              testPrefix="campaign-area"
              onPick={(stat) => void run(async () => {
                await setCampaignStat(client.writer, campaign.id, stat);
                return null;
              })}
            />
          </View>
        )}

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Missionen</Text>
          {missions.length === 0 ? (
            <Text style={styles.muted} testID="campaign-missions-empty">
              Noch keine Mission. Eine Mission ist ein Projekt mit Ende, etwa „Grundkraft aufbauen“.
            </Text>
          ) : (
            <View style={styles.list}>
              {missions.map((mission, index) => {
                const done = mission.status === 'done';
                return (
                  <Pressable
                    key={mission.id}
                    role="button"
                    testID={`mission-row-${mission.id}`}
                    accessibilityLabel={`Mission ${mission.title}`}
                    onPress={() => router.push({ pathname: '/missions/[id]', params: { id: mission.id } })}
                    style={[styles.listRow, index === missions.length - 1 && styles.listRowLast]}
                  >
                    <View style={styles.listText}>
                      <Text style={[styles.listTitle, done && styles.listTitleDone]}>{mission.title}</Text>
                      <Text style={styles.muted} testID={`mission-row-${mission.id}-line`}>
                        {missionLine(mission, missionProgress(mission, data.counts), today)}
                      </Text>
                    </View>
                    <Icon name="chevron" color={colors.muted} size={18} />
                  </Pressable>
                );
              })}
            </View>
          )}
          {campaign !== null && (
            <View style={styles.formRow}>
              <TextInput
                testID="mission-new-input"
                accessibilityLabel="Titel der neuen Mission"
                value={missionTitle}
                onChangeText={setMissionTitle}
                onSubmitEditing={addMission}
                placeholder="Neue Mission"
                placeholderTextColor={colors.muted}
                maxLength={200}
                style={styles.input}
              />
              <Pressable
                role="button"
                testID="mission-new-save"
                disabled={newTitle === null || busy}
                style={[styles.primary, (newTitle === null || busy) && styles.disabled]}
                onPress={addMission}
              >
                <Text style={styles.primaryText}>Anlegen</Text>
              </Pressable>
            </View>
          )}
        </View>

        {campaign !== null && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Aufräumen</Text>
            <View style={styles.wrap}>
              {confirmDelete ? (
                <>
                  <Pressable
                    role="button"
                    testID="campaign-delete-confirm"
                    style={[styles.secondary, styles.danger]}
                    onPress={() => void run(async () => {
                      await deleteCampaign(client.writer, campaign.id, data.missions);
                      back();
                      return null;
                    })}
                  >
                    <Text style={[styles.secondaryText, styles.dangerText]}>Endgültig löschen</Text>
                  </Pressable>
                  <Pressable role="button" testID="campaign-delete-cancel" style={styles.secondary} onPress={() => setConfirmDelete(false)}>
                    <Text style={styles.secondaryText}>Abbrechen</Text>
                  </Pressable>
                </>
              ) : (
                <Pressable role="button" testID="campaign-delete" style={styles.secondary} onPress={() => setConfirmDelete(true)}>
                  <Text style={[styles.secondaryText, styles.dangerText]}>Löschen</Text>
                </Pressable>
              )}
            </View>
            {confirmDelete && (
              <Text style={styles.muted} testID="campaign-delete-hint">
                {deleteHint(missions.length)}
              </Text>
            )}
          </View>
        )}
      </ScrollView>
    </View>
  );
}

function deleteHint(missions: number): string {
  if (missions === 0) {
    return 'Die Kampagne verschwindet auf allen Geräten.';
  }
  const which = missions === 1 ? 'ihre Mission' : `ihre ${missions} Missionen`;
  return `Die Kampagne und ${which} verschwinden auf allen Geräten. Die Quests bleiben, nur ohne Mission.`;
}

function BackButton() {
  return (
    <Pressable role="button" accessibilityLabel="Zurück" testID="campaign-back" style={styles.back} onPress={back}>
      <Icon name="back" color={colors.ink} />
      <Text style={styles.backText}>Zurück</Text>
    </Pressable>
  );
}
