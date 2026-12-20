import { useCallback, useEffect, useState } from 'react';
import { Platform, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAccount, type Account } from '../src/account/account';
import { RescuePanel } from '../src/account/rescue-panel';
import { SignInForms } from '../src/account/sign-in-forms';
import { SignOut } from '../src/account/sign-out';
import { colors, formStyles as styles } from '../src/account/styles';
import { messageOf } from '../src/account/text';
import { encryptionStatus } from '../src/sync/encryption';
import { useRows, useSyncState, type SyncState } from '../src/sync/hooks';
import type { SyncClient } from '../src/sync/sync-client';

interface QuestRow {
  readonly id: string;
  readonly title: string;
  readonly status: string;
  readonly updated_at: string | null;
}

/**
 * Prüfansicht für die Synchronisierung (Roadmap-Schritt 3): anlegen, umbenennen, erledigen und den
 * Abgleich zweier Geräte beobachten, auch ohne Netz. Sitzung und Datenbank teilt sie seit Schritt 4
 * mit den übrigen Screens (AccountProvider); die Browser- und Android-Tests prüfen über sie.
 */
export default function SyncCheckScreen() {
  const account = useAccount();
  switch (account.phase) {
    case 'unconfigured':
      return (
        <View style={styles.page}>
          <Text style={styles.title}>Sync-Prüfung</Text>
          <Text style={styles.muted}>
            Die Synchronisierung ist nicht eingerichtet. Es fehlen EXPO_PUBLIC_SHINKA_API_URL und
            EXPO_PUBLIC_SHINKA_POWERSYNC_URL.
          </Text>
        </View>
      );
    case 'starting':
      return (
        <View style={styles.page}>
          <Text style={styles.muted} testID="sync-starting">
            Lädt …
          </Text>
        </View>
      );
    case 'signed-out':
      return (
        <View style={styles.page}>
          <Text style={styles.title}>Sync-Prüfung</Text>
          <SignInForms config={account.config!} notice={account.notice} onSignedIn={account.signedIn} />
        </View>
      );
    case 'opening':
    case 'failed':
      return (
        <View style={styles.page}>
          <Text style={styles.title}>Sync-Prüfung</Text>
          <Text style={account.failure === null ? styles.muted : styles.critical} testID="sync-opening">
            {account.failure ?? 'Öffnet die lokale Datenbank …'}
          </Text>
        </View>
      );
    case 'ready':
      return <SyncedView account={account} client={account.client!} />;
  }
}

function SyncedView({ account, client }: { account: Account; client: SyncClient }) {
  const session = account.session!;
  const insets = useSafeAreaInsets();

  // Auf iOS und Android zeigt die Ansicht, dass die Datenbank verschlüsselt ist (ADR 0012).
  const [encryption, setEncryption] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    encryptionStatus(client.database, session.userId).then(
      ({ cipher, fileEncrypted }) => {
        if (active) {
          setEncryption(
            cipher === null
              ? Platform.OS === 'web'
                ? 'Datenbank im Browser unverschlüsselt (E10)'
                : 'Datenbank nicht verschlüsselt'
              : `SQLCipher ${cipher}, Datei ${fileEncrypted ? 'verschlüsselt' : 'nicht verschlüsselt'}`,
          );
        }
      },
      (thrown: unknown) => active && setEncryption(`Verschlüsselung nicht prüfbar: ${messageOf(thrown)}`),
    );
    return () => {
      active = false;
    };
  }, [client, session.userId]);

  const state = useSyncState(client.database);
  const quests = useRows<QuestRow>(client.database, 'SELECT id, title, status, updated_at FROM quests ORDER BY id');
  const [title, setTitle] = useState('');

  const create = useCallback(async () => {
    const trimmed = title.trim();
    if (trimmed === '') {
      return;
    }
    setTitle('');
    await client.writer.insert('quests', { title: trimmed, lens: 'general', payload: { v: 1 }, payload_version: 1 });
  }, [client, title]);

  return (
    // Unter Android liegt die Navigationsleiste über dem unteren Rand; der letzte Knopf muss darüber enden.
    <ScrollView contentContainerStyle={[styles.page, { paddingBottom: 24 + insets.bottom }]}>
      <Text style={styles.title}>Sync-Prüfung</Text>
      <Text style={styles.muted} testID="sync-identity">
        Konto {session.name} · Gerät {client.deviceId.slice(-4)}
      </Text>

      <StatusBar state={state} />
      {encryption !== null && (
        <Text style={styles.muted} testID="sync-encryption">
          {encryption}
        </Text>
      )}
      {account.rejected > 0 && (
        <Text style={styles.critical} testID="sync-rejected">
          Vom Server abgelehnt: {account.rejected}
        </Text>
      )}
      {account.rescued !== null && <RescuePanel set={account.rescued} client={client} onDone={account.clearRescued} />}

      <View style={styles.formRow}>
        <TextInput
          testID="new-quest-title"
          accessibilityLabel="Titel der neuen Quest"
          style={styles.input}
          value={title}
          onChangeText={setTitle}
          placeholder="Neue Quest"
          placeholderTextColor={colors.muted}
          onSubmitEditing={create}
        />
        <Pressable testID="new-quest-submit" style={styles.button} onPress={create}>
          <Text style={styles.buttonText}>Anlegen</Text>
        </Pressable>
      </View>

      <View style={styles.list}>
        <Text style={styles.sectionTitle} testID="quest-count">
          Quests ({quests.length})
        </Text>
        {quests.length === 0 && <Text style={styles.muted}>Noch keine Quests.</Text>}
        {quests.map((quest) => (
          <QuestCard key={quest.id} quest={quest} client={client} />
        ))}
      </View>

      <SignOut client={client} connected={state.connected} onSignedOut={account.signedOut} />
    </ScrollView>
  );
}

function StatusBar({ state }: { state: SyncState }) {
  const connection = state.connected ? 'Verbunden' : state.connecting ? 'Verbinde …' : 'Getrennt';
  const synced = state.lastSyncedAt === null ? 'noch nie' : state.lastSyncedAt.toLocaleTimeString('de-DE');
  return (
    <View style={styles.statusRow}>
      <View style={[styles.chip, { borderColor: state.connected ? colors.positive : colors.critical }]}>
        <View style={[styles.dot, { backgroundColor: state.connected ? colors.positive : colors.critical }]} />
        <Text style={styles.chipText} testID="sync-connection">
          {connection}
        </Text>
      </View>
      <View style={styles.chip}>
        <Text style={styles.chipText} testID="sync-pending">
          Wartet auf Upload: {state.pendingUploads}
        </Text>
      </View>
      <View style={styles.chip}>
        <Text style={styles.chipText} testID="sync-last">
          Abgeglichen: {synced}
        </Text>
      </View>
    </View>
  );
}

function QuestCard({ quest, client }: { quest: QuestRow; client: SyncClient }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(quest.title);
  const done = quest.status === 'done';

  const save = async () => {
    setEditing(false);
    if (draft.trim() !== '' && draft.trim() !== quest.title) {
      await client.writer.update('quests', quest.id, { title: draft.trim() });
    }
  };

  return (
    <View style={styles.card} testID={`quest-${quest.id}`}>
      {editing ? (
        <View style={styles.formRow}>
          <TextInput
            testID={`quest-title-input-${quest.id}`}
            accessibilityLabel="Neuer Titel"
            style={styles.input}
            value={draft}
            onChangeText={setDraft}
            onSubmitEditing={save}
            autoFocus
          />
          <Pressable role="button" testID={`quest-save-${quest.id}`} style={styles.button} onPress={save}>
            <Text style={styles.buttonText}>Speichern</Text>
          </Pressable>
        </View>
      ) : (
        <Text style={[styles.questTitle, done && styles.done]} testID={`quest-title-${quest.id}`}>
          {quest.title}
        </Text>
      )}
      <View style={styles.cardActions}>
        <Pressable
            role="button"
          testID={`quest-status-${quest.id}`}
          style={[styles.chip, { borderColor: done ? colors.positive : colors.line }]}
          onPress={() => void client.writer.update('quests', quest.id, { status: done ? 'open' : 'done' })}
        >
          <Text style={[styles.chipText, done && { color: colors.positive }]}>{done ? 'Erledigt' : 'Offen'}</Text>
        </Pressable>
        {!editing && (
          <Pressable
            role="button"
            testID={`quest-edit-${quest.id}`}
            style={styles.chip}
            onPress={() => {
              setDraft(quest.title);
              setEditing(true);
            }}
          >
            <Text style={styles.chipText}>Titel ändern</Text>
          </Pressable>
        )}
      </View>
    </View>
  );
}
