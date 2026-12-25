import type { StatId } from '@shinka/core';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { messageOf } from '../account/text';
import { LENS_VIEWS } from '../lens-views';
import type { SyncClient } from '../sync/sync-client';
import { Icon } from '../ui/icons';
import { colors } from '../ui/theme';
import { createCampaign } from './actions';
import { STAT_LENS, titleOf } from './data';
import { AreaChips, back } from './parts';
import { styles } from './styles';

/**
 * „Neue Kampagne“ als Sheet wie „Neue Quest“ (ADR 0037, Punkt 4): Titel und Bereich, beides Pflicht. Danach öffnet
 * sich die Kampagne, damit gleich die erste Mission folgen kann.
 */
export function CampaignForm({ client }: { client: SyncClient }) {
  const [title, setTitle] = useState('');
  const [stat, setStat] = useState<StatId | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const clean = titleOf(title);
  const ready = clean !== null && stat !== null && !busy;
  const accent = stat === null ? colors.system : colors[LENS_VIEWS[STAT_LENS[stat]].color];

  const create = async () => {
    if (clean === null || stat === null || busy) {
      return;
    }
    setBusy(true);
    setProblem(null);
    try {
      const id = await createCampaign(client.writer, clean, stat);
      router.replace({ pathname: '/campaigns/[id]', params: { id } });
    } catch (thrown) {
      setProblem(`Das ging nicht: ${messageOf(thrown)}`);
      setBusy(false);
    }
  };

  return (
    <View style={styles.screen}>
      <Text
        style={[styles.watermark, { color: accent }]}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        {stat === null ? '道' : LENS_VIEWS[STAT_LENS[stat]].sigil}
      </Text>
      <ScrollView contentContainerStyle={styles.sheet} keyboardShouldPersistTaps="handled">
        <View style={styles.titleRow}>
          <Text style={styles.heading} accessibilityRole="header">
            Neue Kampagne
          </Text>
          <Pressable role="button" accessibilityLabel="Schließen" testID="campaign-form-close" style={styles.iconButton} onPress={back}>
            <Icon name="close" color={colors.ink} />
          </Pressable>
        </View>
        <Text style={styles.muted}>
          Eine Kampagne ist ein Ziel über Monate. Sie wird nicht abgehakt; ihre Missionen und Quests zeigen, wie weit du bist.
        </Text>

        <View style={styles.section}>
          <Text style={styles.label}>Ziel</Text>
          <TextInput
            testID="campaign-form-title"
            accessibilityLabel="Ziel der Kampagne"
            autoFocus
            value={title}
            onChangeText={(next) => {
              setTitle(next);
              setProblem(null);
            }}
            onSubmitEditing={() => void create()}
            placeholder="z. B. 100 kg Bankdrücken"
            placeholderTextColor={colors.muted}
            maxLength={200}
            style={styles.inputLarge}
            returnKeyType="done"
          />
        </View>

        <View style={styles.section}>
          <Text style={styles.label}>Bereich</Text>
          <AreaChips value={stat} onPick={setStat} testPrefix="campaign-form-area" />
        </View>

        {problem !== null && (
          <Text style={styles.critical} testID="campaign-form-error">
            {problem}
          </Text>
        )}
      </ScrollView>
      <View style={styles.footer}>
        <Pressable
          role="button"
          testID="campaign-form-submit"
          disabled={!ready}
          style={[styles.primaryWide, !ready && styles.disabled]}
          onPress={() => void create()}
        >
          <Text style={styles.primaryText}>
            {clean === null ? 'Schreib zuerst das Ziel' : stat === null ? 'Wähl noch den Bereich' : 'Kampagne anlegen'}
          </Text>
        </Pressable>
      </View>
    </View>
  );
}
