import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { COLORS, TYPOGRAPHY } from '@shinka/ui';
import type { ApiProblem, ChangeSet, SignOutReport } from '@shinka/sync';
import { syncConfig, type SyncConfig } from '../src/sync/config';
import { encryptionStatus } from '../src/sync/encryption';
import { useRows, useSyncState, type SyncState } from '../src/sync/hooks';
import { restartToFinishWipe } from '../src/sync/restart';
import { saveChangeSet } from '../src/sync/save-file';
import { SyncClient, prepareStart, requestEmailCode, signInForTest, signInWithEmailCode, type Session } from '../src/sync/sync-client';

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

/** „1 Änderung“, „2 Änderungen“ */
function changes(count: number): string {
  return count === 1 ? '1 Änderung' : `${count} Änderungen`;
}

function messageOf(thrown: unknown): string {
  return thrown instanceof Error ? thrown.message : String(thrown);
}

function SignedIn({ config }: { config: SyncConfig }) {
  const [ready, setReady] = useState(false);
  const [session, setSession] = useState<Session | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    // Vor allem anderen: abgebrochenes Löschen fortsetzen, fremde lokale Daten entfernen (ADR 0012).
    prepareStart().then(
      (start) => {
        if (active) {
          setSession(start.session);
          setNotice(start.notice);
          setReady(true);
        }
      },
      (thrown: unknown) => {
        if (active) {
          setNotice(`Lokale Daten ließen sich nicht aufräumen: ${messageOf(thrown)}`);
          setReady(true);
        }
      },
    );
    return () => {
      active = false;
    };
  }, []);

  if (!ready) {
    return (
      <View style={styles.page}>
        <Text style={styles.muted} testID="sync-starting">
          Lädt …
        </Text>
      </View>
    );
  }
  if (session === null) {
    return <SignIn config={config} notice={notice} onSignedIn={setSession} />;
  }
  return (
    <SyncedQuests
      key={session.userId}
      config={config}
      session={session}
      onSignedOut={(message, incomplete) => {
        // Bleibt im Browser etwas zurück, beendet ein Neuladen das Löschen (restart.web.ts).
        if (incomplete && restartToFinishWipe(message)) {
          return;
        }
        setNotice(
          incomplete ? 'Einige lokale Daten ließen sich nicht löschen; die App versucht es beim nächsten Start erneut.' : message,
        );
        setSession(null);
      }}
    />
  );
}

function SignIn({ config, notice, onSignedIn }: { config: SyncConfig; notice: string | null; onSignedIn: (session: Session) => void }) {
  return (
    <View style={styles.page}>
      <Text style={styles.title}>Sync-Prüfung</Text>
      {notice !== null && (
        <Text style={styles.critical} testID="sign-in-notice">
          {notice}
        </Text>
      )}
      {config.supabase !== null && <EmailSignIn config={config} onSignedIn={onSignedIn} />}
      {config.testLoginUrl !== null && <TestSignIn config={config} onSignedIn={onSignedIn} />}
      {config.supabase === null && config.testLoginUrl === null && (
        <Text style={styles.muted}>
          Keine Anmeldung eingerichtet. Es fehlen EXPO_PUBLIC_SUPABASE_URL und EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY.
        </Text>
      )}
    </View>
  );
}

/** Anmeldung ohne Passwort mit einem Code per E-Mail über Supabase (E2, E7, ADR 0019). */
function EmailSignIn({ config, onSignedIn }: { config: SyncConfig; onSignedIn: (session: Session) => void }) {
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (thrown) {
      setError(messageOf(thrown));
    } finally {
      setBusy(false);
    }
  };

  const send = () =>
    run(async () => {
      await requestEmailCode(config, email);
      setSentTo(email.trim().toLowerCase());
    });

  const verify = () =>
    run(async () => {
      if (sentTo !== null) {
        onSignedIn(await signInWithEmailCode(config, sentTo, code));
      }
    });

  return (
    <View style={styles.list}>
      <Text style={styles.sectionTitle}>Mit E-Mail-Code anmelden</Text>
      {sentTo === null ? (
        <View style={styles.formRow}>
          <TextInput
            testID="email-input"
            accessibilityLabel="E-Mail-Adresse"
            style={styles.input}
            value={email}
            onChangeText={setEmail}
            placeholder="E-Mail-Adresse"
            placeholderTextColor={colors.muted}
            autoCapitalize="none"
            autoComplete="email"
            keyboardType="email-address"
            onSubmitEditing={() => void send()}
          />
          <Pressable role="button" testID="email-send" style={styles.button} disabled={busy || email.trim() === ''} onPress={() => void send()}>
            <Text style={styles.buttonText}>Code senden</Text>
          </Pressable>
        </View>
      ) : (
        <>
          <Text style={styles.muted} testID="email-sent">
            Der Code ist an {sentTo} unterwegs.
          </Text>
          <View style={styles.formRow}>
            <TextInput
              testID="code-input"
              accessibilityLabel="Code aus der E-Mail"
              style={styles.input}
              value={code}
              onChangeText={setCode}
              placeholder="Code aus der E-Mail"
              placeholderTextColor={colors.muted}
              autoComplete="one-time-code"
              textContentType="oneTimeCode"
              keyboardType="number-pad"
              onSubmitEditing={() => void verify()}
            />
            <Pressable role="button" testID="code-submit" style={styles.button} disabled={busy || code.trim() === ''} onPress={() => void verify()}>
              <Text style={styles.buttonText}>Anmelden</Text>
            </Pressable>
          </View>
          <Pressable
            role="button"
            testID="email-change"
            style={styles.chip}
            disabled={busy}
            onPress={() => {
              setSentTo(null);
              setCode('');
            }}
          >
            <Text style={styles.chipText}>Andere Adresse</Text>
          </Pressable>
        </>
      )}
      {error !== null && (
        <Text style={styles.critical} testID="email-error">
          {error}
        </Text>
      )}
    </View>
  );
}

/** Nur in Entwicklung und CI: Anmeldung über den Test-Anmeldedienst (ADR 0018). */
function TestSignIn({ config, onSignedIn }: { config: SyncConfig; onSignedIn: (session: Session) => void }) {
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      onSignedIn(await signInForTest(config, name.trim()));
    } catch (thrown) {
      setError(messageOf(thrown));
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.list}>
      <Text style={styles.muted}>Anmeldung über den Test-Anmeldedienst, nur für Entwicklung und Tests.</Text>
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

type SignedOutHandler = (message: string | null, incomplete: boolean) => void;

/** Öffnet die Datenbank des Kontos, auf iOS und Android mit dem Schlüssel aus dem Schlüsselbund. */
function SyncedQuests({ config, session, onSignedOut }: { config: SyncConfig; session: Session; onSignedOut: SignedOutHandler }) {
  const [client, setClient] = useState<SyncClient | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [problem, setProblem] = useState<ApiProblem | null>(null);
  const [rejected, setRejected] = useState(0);

  useEffect(() => {
    let active = true;
    let opened: SyncClient | null = null;
    SyncClient.open(config, session, {
      onProblem: setProblem,
      onRejected: (results) => setRejected((count) => count + results.length),
    }).then(
      (next) => {
        if (!active) {
          void next.close();
          return;
        }
        opened = next;
        setClient(next);
        void next.connect();
      },
      (thrown: unknown) => {
        if (active) {
          setFailure(`Die lokale Datenbank ließ sich nicht öffnen: ${messageOf(thrown)}`);
        }
      },
    );
    return () => {
      active = false;
      void opened?.close();
    };
  }, [config, session]);

  if (client === null) {
    return (
      <View style={styles.page}>
        <Text style={styles.title}>Sync-Prüfung</Text>
        <Text style={failure === null ? styles.muted : styles.critical} testID="sync-opening">
          {failure ?? 'Öffnet die lokale Datenbank …'}
        </Text>
      </View>
    );
  }
  return <SyncedView client={client} session={session} problem={problem} rejected={rejected} onSignedOut={onSignedOut} />;
}

function SyncedView({
  client,
  session,
  problem,
  rejected,
  onSignedOut,
}: {
  client: SyncClient;
  session: Session;
  problem: ApiProblem | null;
  rejected: number;
  onSignedOut: SignedOutHandler;
}) {

  // Ein Problem mit Konto oder Gerät beendet die Sitzung genau einmal, auch wenn es öfter gemeldet wird.
  const ending = useRef(false);
  useEffect(() => {
    if (problem === null || ending.current) {
      return;
    }
    if (problem.endsSession) {
      ending.current = true;
      void client
        .signOut()
        .then((report) =>
          onSignedOut('Das Konto ist gesperrt oder gelöscht; die lokalen Daten sind entfernt.', report.erase.failed.length > 0),
        );
    } else if (problem.kind === 'device-revoked') {
      ending.current = true;
      void client.rescueAfterRevocation().then(
        ({ rescued, erase }) =>
          onSignedOut(
            rescued === 0
              ? 'Dieses Gerät wurde beim Server abgemeldet. Die lokalen Daten sind entfernt; melde dich erneut an.'
              : `Dieses Gerät wurde beim Server abgemeldet. ${changes(rescued)} vor dem Hochladen gesichert; melde dich mit demselben Konto wieder an, um sie zu übernehmen.`,
            erase.failed.length > 0,
          ),
        // Ließ sich nichts sichern, bleibt alles, wie es ist; ein Neuladen würde nur dasselbe wiederholen.
        (thrown: unknown) => onSignedOut(`Dieses Gerät wurde beim Server abgemeldet: ${messageOf(thrown)}`, false),
      );
    }
  }, [problem, client, onSignedOut]);

  // Gerettete Änderungen bietet die App erst nach dem ersten vollständigen Abgleich an.
  const [rescued, setRescued] = useState<ChangeSet | null>(null);
  useEffect(() => {
    let active = true;
    client.database
      .waitForFirstSync()
      .then(() => client.rescuedChanges())
      .then((set) => {
        if (active) {
          setRescued(set);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [client]);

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
    <ScrollView contentContainerStyle={styles.page}>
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
      {rejected > 0 && (
        <Text style={styles.critical} testID="sync-rejected">
          Vom Server abgelehnt: {rejected}
        </Text>
      )}
      {rescued !== null && <RescuePanel set={rescued} client={client} onDone={() => setRescued(null)} />}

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

      <SignOut client={client} connected={state.connected} onSignedOut={onSignedOut} />
    </ScrollView>
  );
}

function signedOutMessage(report: SignOutReport): string | null {
  return report.serverSignedOut
    ? null
    : 'Abgemeldet. Der Server war nicht erreichbar; dort läuft das Gerät nach 180 Tagen ohne Kontakt ab.';
}

/**
 * Abmelden (ADR 0012, Punkt 4): Wartet noch etwas auf den Upload, bietet die App an, es erst
 * hochzuladen oder als Datei zu sichern. Verwerfen geht nur ausdrücklich.
 */
function SignOut({
  client,
  connected,
  onSignedOut,
}: {
  client: SyncClient;
  connected: boolean;
  onSignedOut: (message: string | null, incomplete: boolean) => void;
}) {
  const [pending, setPending] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [exported, setExported] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  const finish = async () => {
    setBusy(true);
    const report = await client.signOut();
    onSignedOut(signedOutMessage(report), report.erase.failed.length > 0);
  };

  const start = async () => {
    const count = await client.pendingUploads();
    if (count === 0) {
      await finish();
    } else {
      setPending(count);
    }
  };

  const uploadFirst = async () => {
    setBusy(true);
    setFailure(null);
    const left = await client.waitForUploads();
    if (left === 0) {
      await finish();
    } else {
      setPending(left);
      setFailure(`${changes(left)} noch nicht hochgeladen. Versuche es erneut oder sichere sie als Datei.`);
      setBusy(false);
    }
  };

  const exportFirst = async () => {
    setFailure(null);
    try {
      await saveChangeSet(await client.unsentChanges());
      setExported(true);
    } catch (thrown) {
      setFailure(`Sichern ging nicht: ${messageOf(thrown)}`);
    }
  };

  if (pending === null) {
    return (
      <Pressable role="button" testID="sign-out" style={styles.secondaryButton} disabled={busy} onPress={() => void start()}>
        <Text style={styles.secondaryButtonText}>Abmelden und lokale Daten löschen</Text>
      </Pressable>
    );
  }
  return (
    <View style={styles.panel} testID="sign-out-panel">
      <Text style={styles.sectionTitle} testID="sign-out-pending">
        {changes(pending)} noch nicht hochgeladen
      </Text>
      <Text style={styles.muted}>
        Lade sie vor dem Abmelden hoch oder sichere sie als Datei. Beim Abmelden verschwinden alle lokalen Daten dieses Kontos.
      </Text>
      <View style={styles.buttonRow}>
        <Pressable
            role="button"
          testID="sign-out-upload"
          style={[styles.button, (!connected || busy) && styles.disabled]}
          disabled={!connected || busy}
          onPress={() => void uploadFirst()}
        >
          <Text style={styles.buttonText}>{connected ? 'Hochladen und abmelden' : 'Hochladen geht nur mit Netz'}</Text>
        </Pressable>
        <Pressable role="button" testID="sign-out-export" style={styles.chip} disabled={busy} onPress={() => void exportFirst()}>
          <Text style={styles.chipText}>Als Datei sichern</Text>
        </Pressable>
      </View>
      {exported && (
        <Text style={styles.muted} testID="sign-out-exported">
          Als Datei gesichert.
        </Text>
      )}
      {failure !== null && (
        <Text style={styles.critical} testID="sign-out-failure">
          {failure}
        </Text>
      )}
      <View style={styles.buttonRow}>
        <Pressable role="button" testID="sign-out-discard" style={styles.chip} disabled={busy} onPress={() => void finish()}>
          <Text style={[styles.chipText, { color: colors.critical }]}>
            {exported ? 'Abmelden' : 'Verwerfen und abmelden'}
          </Text>
        </Pressable>
        <Pressable role="button" testID="sign-out-cancel" style={styles.chip} disabled={busy} onPress={() => setPending(null)}>
          <Text style={styles.chipText}>Abbrechen</Text>
        </Pressable>
      </View>
    </View>
  );
}

/** Gerettete Änderungen nach einer Abmeldung durch den Server übernehmen, sichern oder verwerfen. */
function RescuePanel({ set, client, onDone }: { set: ChangeSet; client: SyncClient; onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<string | null>(null);

  const act = async (action: () => Promise<string | null>) => {
    setBusy(true);
    try {
      const message = await action();
      if (message === null) {
        onDone();
      } else {
        setResult(message);
      }
    } catch (thrown) {
      setResult(`Das ging nicht: ${messageOf(thrown)}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.panel} testID="rescue-panel">
      <Text style={styles.sectionTitle} testID="rescue-count">
        {changes(set.changes.length)} gerettet
      </Text>
      <Text style={styles.muted}>Sie stammen aus der Zeit, bevor der Server dieses Gerät abgemeldet hat, und wurden nie hochgeladen.</Text>
      {result === null ? (
        <View style={styles.buttonRow}>
          <Pressable
            role="button"
            testID="rescue-apply"
            style={styles.button}
            disabled={busy}
            onPress={() =>
              void act(async () => {
                const { applied, skipped } = await client.applyRescued(set);
                return skipped === 0 ? `${changes(applied)} übernommen.` : `${changes(applied)} übernommen, ${skipped} übersprungen.`;
              })
            }
          >
            <Text style={styles.buttonText}>Übernehmen</Text>
          </Pressable>
          <Pressable
            role="button"
            testID="rescue-export"
            style={styles.chip}
            disabled={busy}
            onPress={() =>
              void act(async () => {
                await saveChangeSet(set);
                return 'Als Datei gesichert. Das Paket bleibt, bis du es übernimmst oder verwirfst.';
              })
            }
          >
            <Text style={styles.chipText}>Als Datei sichern</Text>
          </Pressable>
          <Pressable
            role="button"
            testID="rescue-discard"
            style={styles.chip}
            disabled={busy}
            onPress={() =>
              void act(async () => {
                await client.discardRescued();
                return null;
              })
            }
          >
            <Text style={[styles.chipText, { color: colors.critical }]}>Verwerfen</Text>
          </Pressable>
        </View>
      ) : (
        <View style={styles.buttonRow}>
          <Text style={styles.muted} testID="rescue-result">
            {result}
          </Text>
          <Pressable role="button" testID="rescue-close" style={styles.chip} onPress={onDone}>
            <Text style={styles.chipText}>Schließen</Text>
          </Pressable>
        </View>
      )}
    </View>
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
  panel: {
    backgroundColor: colors.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 14,
    gap: 10,
  },
  buttonRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    alignItems: 'center',
  },
  disabled: {
    opacity: 0.5,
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
