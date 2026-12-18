import { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { COLORS, TYPOGRAPHY } from '@shinka/ui';
import type { ApiProblem } from '@shinka/sync';
import { syncConfig, type SyncConfig } from '../src/sync/config';
import { useRows, useSyncState, type SyncState } from '../src/sync/hooks';
import { SyncClient, signInForTest, storedSession, type Session } from '../src/sync/sync-client';

const colors = COLORS.yoru;
const scale = TYPOGRAPHY.scale;

interface QuestRow {
  readonly id: string;
  readonly title: string;
  readonly status: string;
  readonly updated_at: string | null;
}

/**
 * Prüfansicht für die Synchronisierung (Roadmap-Schritt 3): anlegen, umbenennen, erledigen und den
 * Abgleich zweier Geräte beobachten, auch ohne Netz. Die eigentlichen Ansichten für Quests folgen in
 * Schritt 4. Angemeldet wird hier nur über den Test-Anmeldedienst.
 */
export default function SyncCheckScreen() {
  const config = useMemo(() => syncConfig(), []);
  if (config === null) {
    return (
      <View style={styles.page}>
        <Text style={styles.title}>Sync-Prüfung</Text>
        <Text style={styles.muted}>
          Die Synchronisierung ist nicht eingerichtet. Es fehlen EXPO_PUBLIC_SHINKA_API_URL und
          EXPO_PUBLIC_SHINKA_POWERSYNC_URL.
        </Text>
      </View>
    );
  }
  return <SignedIn config={config} />;
}

function SignedIn({ config }: { config: SyncConfig }) {
  const [session, setSession] = useState<Session | null>(storedSession);
  const [notice, setNotice] = useState<string | null>(null);

  if (session === null) {
    return <SignIn config={config} notice={notice} onSignedIn={setSession} />;
  }
  return (
    <SyncedQuests
      key={session.userId}
      config={config}
      session={session}
      onSignedOut={(message) => {
        setNotice(message);
        setSession(null);
      }}
    />
  );
}

function SignIn({ config, notice, onSignedIn }: { config: SyncConfig; notice: string | null; onSignedIn: (session: Session) => void }) {
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (config.testLoginUrl === null) {
    return (
      <View style={styles.page}>
        <Text style={styles.title}>Sync-Prüfung</Text>
        <Text style={styles.muted}>Ohne Test-Anmeldedienst gibt es hier keine Anmeldung; die echte folgt in Teil 2.</Text>
      </View>
    );
  }

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      onSignedIn(await signInForTest(config, name.trim()));
    } catch (thrown) {
      setError(thrown instanceof Error ? thrown.message : String(thrown));
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.page}>
      <Text style={styles.title}>Sync-Prüfung</Text>
      <Text style={styles.muted}>Anmeldung über den Test-Anmeldedienst, nur für Entwicklung und Tests.</Text>
      {notice !== null && <Text style={styles.critical}>{notice}</Text>}
      <View style={styles.formRow}>
        <TextInput
          testID="login-name"
          accessibilityLabel="Name des Testkontos"
          style={styles.input}
          value={name}
          onChangeText={setName}
          placeholder="Name des Testkontos"
          placeholderTextColor={colors.muted}
          autoCapitalize="none"
          onSubmitEditing={submit}
        />
        <Pressable testID="login-submit" style={styles.button} disabled={busy || name.trim() === ''} onPress={submit}>
          <Text style={styles.buttonText}>Anmelden</Text>
        </Pressable>
      </View>
      {error !== null && <Text style={styles.critical}>{error}</Text>}
    </View>
  );
}

function SyncedQuests({
  config,
  session,
  onSignedOut,
}: {
  config: SyncConfig;
  session: Session;
  onSignedOut: (message: string | null) => void;
}) {
  const [problem, setProblem] = useState<ApiProblem | null>(null);
  const [rejected, setRejected] = useState(0);
  const client = useMemo(
    () => new SyncClient(config, session, { onProblem: setProblem, onRejected: (results) => setRejected((count) => count + results.length) }),
    [config, session],
  );
  useEffect(() => {
    void client.connect();
    return () => {
      void client.close();
    };
  }, [client]);

  useEffect(() => {
    if (problem?.endsSession) {
      void client.signOut().then(() => onSignedOut('Das Konto ist gesperrt oder gelöscht; die lokalen Daten sind entfernt.'));
    }
  }, [problem, client, onSignedOut]);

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
    <ScrollView contentContainerStyle={styles.page}>
      <Text style={styles.title}>Sync-Prüfung</Text>
      <Text style={styles.muted} testID="sync-identity">
        Konto {session.name} · Gerät {client.deviceId.slice(-4)}
      </Text>

      <StatusBar state={state} />
      {rejected > 0 && (
        <Text style={styles.critical} testID="sync-rejected">
          Vom Server abgelehnt: {rejected}
        </Text>
      )}
      {problem?.kind === 'device-revoked' && (
        <Text style={styles.critical}>Dieses Gerät ist beim Server abgemeldet; der Neuabgleich folgt in Teil 2.</Text>
      )}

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

      <Pressable testID="sign-out" style={styles.secondaryButton} onPress={() => void client.signOut().then(() => onSignedOut(null))}>
        <Text style={styles.secondaryButtonText}>Abmelden und lokale Daten löschen</Text>
      </Pressable>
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
          <Pressable testID={`quest-save-${quest.id}`} style={styles.button} onPress={save}>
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
          testID={`quest-status-${quest.id}`}
          style={[styles.chip, { borderColor: done ? colors.positive : colors.line }]}
          onPress={() => void client.writer.update('quests', quest.id, { status: done ? 'open' : 'done' })}
        >
          <Text style={[styles.chipText, done && { color: colors.positive }]}>{done ? 'Erledigt' : 'Offen'}</Text>
        </Pressable>
        {!editing && (
          <Pressable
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

const styles = StyleSheet.create({
  page: {
    padding: 24,
    gap: 16,
    maxWidth: 560,
    width: '100%',
    alignSelf: 'center',
  },
  title: {
    color: colors.ink,
    fontSize: scale[5],
    fontWeight: '700',
  },
  sectionTitle: {
    color: colors.ink,
    fontSize: scale[3],
    fontWeight: '600',
  },
  muted: {
    color: colors.muted,
    fontSize: scale[2],
  },
  critical: {
    color: colors.critical,
    fontSize: scale[2],
  },
  statusRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  chipText: {
    color: colors.ink,
    fontSize: scale[1],
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  formRow: {
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
  },
  input: {
    flex: 1,
    color: colors.ink,
    backgroundColor: colors.surface2,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: scale[2],
  },
  button: {
    backgroundColor: colors.button,
    borderRadius: 10,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  buttonText: {
    color: colors.buttonText,
    fontSize: scale[2],
    fontWeight: '600',
  },
  secondaryButton: {
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.line,
    paddingHorizontal: 16,
    paddingVertical: 10,
    alignSelf: 'flex-start',
  },
  secondaryButtonText: {
    color: colors.muted,
    fontSize: scale[1],
  },
  list: {
    gap: 10,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: 12,
    padding: 14,
    gap: 10,
  },
  questTitle: {
    color: colors.ink,
    fontSize: scale[3],
  },
  done: {
    color: colors.muted,
    textDecorationLine: 'line-through',
  },
  cardActions: {
    flexDirection: 'row',
    gap: 8,
  },
});
