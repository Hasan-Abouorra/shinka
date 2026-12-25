import { useIsFocused } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import type { AccountDeletion, DeviceStatus } from '@shinka/sync';
import { colors, formStyles } from '../account/styles';
import { messageOf } from '../account/text';
import { useRows, type SyncState } from '../sync/hooks';
import { saveTextFile } from '../sync/save-file';
import type { SyncClient } from '../sync/sync-client';
import { fonts, scale } from '../ui/theme';
import {
  deletionConfirmed,
  deviceList,
  exportFileName,
  missingFromExport,
  pendingLine,
  revokedLine,
  syncStatusLine,
} from './account-data';

/** Jetzt, alle `intervalMs` neu, damit „vor 5 Minuten“ weiterzählt. */
function useNow(intervalMs: number): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), intervalMs);
    return () => clearInterval(timer);
  }, [intervalMs]);
  return now;
}

/** Stand des Abgleichs (ADR 0031, Punkt 2): Verbindung, letzter Abgleich, wartende Änderungen. */
export function SyncStatus({ state }: { state: SyncState }) {
  const now = useNow(30_000);
  return (
    <View style={styles.lines}>
      <Text style={styles.line} testID="profile-sync-status">
        {syncStatusLine(state, now)}
      </Text>
      <Text style={styles.line} testID="profile-sync-pending">
        {pendingLine(state.pendingUploads)}
      </Text>
    </View>
  );
}

type ExportKind = 'json' | 'csv';

interface Exports {
  readonly busy: ExportKind | null;
  readonly saved: readonly string[];
  readonly failure: string | null;
  readonly run: (kind: ExportKind) => Promise<void>;
}

/** Export vom Server als Datei (ADR 0031, Punkt 6); den Namen setzt die App mit dem lokalen Tag. */
function useExports(client: SyncClient, day: string): Exports {
  const [busy, setBusy] = useState<ExportKind | null>(null);
  const [saved, setSaved] = useState<readonly string[]>([]);
  const [failure, setFailure] = useState<string | null>(null);
  const run = useCallback(
    async (kind: ExportKind) => {
      setBusy(kind);
      setFailure(null);
      try {
        const text = kind === 'json' ? await client.exportAll() : await client.exportVocabulary();
        const name = exportFileName(kind, day);
        await saveTextFile(
          kind === 'json'
            ? { name, text, mimeType: 'application/json', title: 'Alle Daten sichern' }
            : { name, text, mimeType: 'text/csv', byteOrderMark: true, title: 'Vokabeln sichern' },
        );
        setSaved((list) => (list.includes(name) ? list : [...list, name]));
      } catch (thrown) {
        setFailure(`Der Export ging nicht: ${messageOf(thrown)}`);
      } finally {
        setBusy(null);
      }
    },
    [client, day],
  );
  return { busy, saved, failure, run };
}

/**
 * Fehlen Änderungen im Export, sagt die App das und bietet an, sie erst hochzuladen (ADR 0031, Punkt 7).
 * Hochladen übernimmt PowerSync, solange das Gerät verbunden ist; die App wartet darauf.
 */
function PendingHint({ client, state, prefix }: { client: SyncClient; state: SyncState; prefix: string }) {
  const [waiting, setWaiting] = useState(false);
  if (state.pendingUploads === 0) {
    return null;
  }
  const disabled = !state.connected || waiting;
  return (
    <View style={styles.hint}>
      <Text style={styles.line} testID={`${prefix}-pending`}>
        {missingFromExport(state.pendingUploads)}
      </Text>
      <Pressable
        role="button"
        testID={`${prefix}-upload`}
        style={[formStyles.chip, styles.start, disabled && formStyles.disabled]}
        disabled={disabled}
        onPress={() => {
          setWaiting(true);
          void client.waitForUploads().finally(() => setWaiting(false));
        }}
      >
        <Text style={formStyles.chipText}>{state.connected ? 'Erst hochladen' : 'Hochladen geht nur mit Netz'}</Text>
      </Pressable>
    </View>
  );
}

function ExportButtons({ exports, connected, prefix }: { exports: Exports; connected: boolean; prefix: string }) {
  const disabled = !connected || exports.busy !== null;
  return (
    <View style={styles.lines}>
      <View style={formStyles.buttonRow}>
        <Pressable
          role="button"
          testID={`${prefix}-json`}
          style={[formStyles.button, disabled && formStyles.disabled]}
          disabled={disabled}
          onPress={() => void exports.run('json')}
        >
          <Text style={formStyles.buttonText}>{exports.busy === 'json' ? 'Export läuft …' : 'Alle Daten als JSON'}</Text>
        </Pressable>
        <Pressable
          role="button"
          testID={`${prefix}-csv`}
          style={[formStyles.chip, disabled && formStyles.disabled]}
          disabled={disabled}
          onPress={() => void exports.run('csv')}
        >
          <Text style={formStyles.chipText}>{exports.busy === 'csv' ? 'Export läuft …' : 'Vokabeln als CSV'}</Text>
        </Pressable>
      </View>
      {!connected && <Text style={styles.line}>Der Export kommt vom Server und geht nur mit Netz.</Text>}
      {exports.saved.length > 0 && (
        <Text style={styles.line} testID={`${prefix}-saved`}>
          Gesichert: {exports.saved.join(', ')}
        </Text>
      )}
      {exports.failure !== null && (
        <Text style={formStyles.critical} testID={`${prefix}-failure`}>
          {exports.failure}
        </Text>
      )}
    </View>
  );
}

/** Export jederzeit (ADR 0017, Punkt 8): alle Daten als JSON, Vokabeln als CSV. */
export function ExportSection({ client, state, day }: { client: SyncClient; state: SyncState; day: string }) {
  const exports = useExports(client, day);
  return (
    <View style={styles.lines}>
      <PendingHint client={client} state={state} prefix="profile-export" />
      <ExportButtons exports={exports} connected={state.connected} prefix="profile-export" />
    </View>
  );
}

/**
 * Eigene Geräte (ADR 0031, Punkte 3 bis 5): vom Server mit Zustand und letztem Kontakt, die Plattform aus
 * der Tabelle `devices`. Die Liste lädt jedes Mal neu, wenn das Profil in den Vordergrund kommt. Andere
 * Geräte lassen sich mit Rückfrage entfernen.
 */
export function DevicesSection({ client }: { client: SyncClient }) {
  const focused = useIsFocused();
  const now = useNow(60_000);
  const local = useRows<{ id: string; platform: string | null }>(client.database, 'SELECT id, platform FROM devices');
  const [server, setServer] = useState<readonly DeviceStatus[] | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [round, setRound] = useState(0);
  const [confirming, setConfirming] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!focused) {
      return undefined;
    }
    let active = true;
    client.devices().then(
      (list) => {
        if (active) {
          setServer(list);
          setFailure(null);
        }
      },
      (thrown: unknown) => {
        if (active) {
          setFailure(`Die Geräte ließen sich nicht laden: ${messageOf(thrown)}`);
        }
      },
    );
    return () => {
      active = false;
    };
  }, [client, round, focused]);

  const platforms = useMemo(() => new Map(local.map((row) => [row.id, row.platform ?? ''])), [local]);
  const list = useMemo(
    () => (server === null ? null : deviceList(server, platforms, client.deviceId, now)),
    [server, platforms, client.deviceId, now],
  );

  const remove = async (deviceId: string) => {
    setBusy(true);
    try {
      await client.removeDevice(deviceId);
      setConfirming(null);
      setRound((value) => value + 1);
    } catch (thrown) {
      setFailure(`Das Gerät ließ sich nicht entfernen: ${messageOf(thrown)}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.lines}>
      {list === null && failure === null && (
        <Text style={styles.line} testID="profile-devices-loading">
          Geräte werden geladen …
        </Text>
      )}
      {list !== null &&
        list.active.map((row) => (
          <View key={row.deviceId} style={styles.device} testID={`profile-device-${row.deviceId}`}>
            <View style={styles.deviceHead}>
              <View style={styles.deviceText}>
                <Text style={styles.deviceName} testID={`profile-device-name-${row.deviceId}`}>
                  {row.isThis ? `${row.name} · dieses Gerät` : row.name}
                </Text>
                <Text style={styles.line} testID={`profile-device-seen-${row.deviceId}`}>
                  {row.lastSeen}
                </Text>
                {row.expires !== null && <Text style={formStyles.critical}>{row.expires}</Text>}
              </View>
              {!row.isThis && confirming !== row.deviceId && (
                <Pressable
                  role="button"
                  testID={`profile-device-remove-${row.deviceId}`}
                  style={formStyles.chip}
                  disabled={busy}
                  onPress={() => setConfirming(row.deviceId)}
                >
                  <Text style={formStyles.chipText}>Entfernen</Text>
                </Pressable>
              )}
            </View>
            {confirming === row.deviceId && (
              <View style={styles.hint}>
                <Text style={styles.line}>
                  Das Gerät wird abgemeldet. Beim nächsten Kontakt löscht es seine Daten; was es noch nicht hochgeladen hat, sichert es
                  vorher.
                </Text>
                <View style={formStyles.buttonRow}>
                  <Pressable
                    role="button"
                    testID={`profile-device-confirm-${row.deviceId}`}
                    style={[styles.danger, busy && formStyles.disabled]}
                    disabled={busy}
                    onPress={() => void remove(row.deviceId)}
                  >
                    <Text style={styles.dangerText}>Gerät entfernen</Text>
                  </Pressable>
                  <Pressable role="button" style={formStyles.chip} disabled={busy} onPress={() => setConfirming(null)}>
                    <Text style={formStyles.chipText}>Abbrechen</Text>
                  </Pressable>
                </View>
              </View>
            )}
          </View>
        ))}
      {list !== null && list.revoked > 0 && (
        <Text style={styles.line} testID="profile-devices-revoked">
          {revokedLine(list.revoked)}
        </Text>
      )}
      {failure !== null && (
        <View style={styles.lines}>
          <Text style={formStyles.critical} testID="profile-devices-failure">
            {failure}
          </Text>
          <Pressable
            role="button"
            testID="profile-devices-retry"
            style={[formStyles.chip, styles.start]}
            onPress={() => setRound((value) => value + 1)}
          >
            <Text style={formStyles.chipText}>Erneut laden</Text>
          </Pressable>
        </View>
      )}
    </View>
  );
}

/**
 * Konto löschen in zwei Schritten (ADR 0031, Punkt 8): erst das verpflichtende Angebot, die Daten zu sichern,
 * dann die Bestätigung mit dem Wort „löschen“. Danach löscht die App alle lokalen Daten (Punkt 9).
 */
export function DeleteAccount({
  client,
  state,
  day,
  onDeleted,
}: {
  client: SyncClient;
  state: SyncState;
  day: string;
  onDeleted: (outcome: AccountDeletion) => Promise<void>;
}) {
  const [step, setStep] = useState<'closed' | 'export' | 'confirm'>('closed');
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const exports = useExports(client, day);

  const close = () => {
    setStep('closed');
    setInput('');
    setFailure(null);
  };

  const confirm = async () => {
    setBusy(true);
    setFailure(null);
    try {
      await onDeleted(await client.deleteAccount());
    } catch (thrown) {
      setFailure(`Das Konto ließ sich nicht löschen: ${messageOf(thrown)}`);
      setBusy(false);
    }
  };

  if (step === 'closed') {
    return (
      <Pressable role="button" testID="profile-delete" style={formStyles.secondaryButton} onPress={() => setStep('export')}>
        <Text style={[formStyles.secondaryButtonText, { color: colors.critical }]}>Konto löschen</Text>
      </Pressable>
    );
  }
  const ready = deletionConfirmed(input) && state.connected && !busy;
  return (
    <View style={formStyles.panel} testID="profile-delete-panel">
      <Text style={styles.panelTitle}>Konto löschen</Text>
      <Text style={styles.line}>
        Das löscht dein Konto und alle Daten, beim Server und auf allen Geräten. Das lässt sich nicht rückgängig machen.
      </Text>
      {step === 'export' ? (
        <>
          <Text style={styles.line} testID="profile-delete-offer">
            Sichere deine Daten vorher: alle als JSON, Vokabeln zusätzlich als CSV.
          </Text>
          <PendingHint client={client} state={state} prefix="profile-delete" />
          <ExportButtons exports={exports} connected={state.connected} prefix="profile-delete-export" />
          <View style={formStyles.buttonRow}>
            <Pressable role="button" testID="profile-delete-next" style={formStyles.chip} disabled={exports.busy !== null} onPress={() => setStep('confirm')}>
              <Text style={formStyles.chipText}>{exports.saved.length > 0 ? 'Weiter' : 'Ohne Sicherung weiter'}</Text>
            </Pressable>
            <Pressable role="button" testID="profile-delete-cancel" style={formStyles.chip} onPress={close}>
              <Text style={formStyles.chipText}>Abbrechen</Text>
            </Pressable>
          </View>
        </>
      ) : (
        <>
          <Text style={styles.line}>Tippe „löschen“ ein, um zu bestätigen.</Text>
          <TextInput
            testID="profile-delete-input"
            value={input}
            onChangeText={setInput}
            autoCapitalize="none"
            autoCorrect={false}
            accessibilityLabel="Bestätigung: löschen"
            placeholder="löschen"
            placeholderTextColor={colors.muted}
            style={formStyles.input}
            editable={!busy}
          />
          <View style={formStyles.buttonRow}>
            <Pressable
              role="button"
              testID="profile-delete-confirm"
              style={[styles.danger, !ready && formStyles.disabled]}
              disabled={!ready}
              onPress={() => void confirm()}
            >
              <Text style={styles.dangerText}>
                {busy ? 'Wird gelöscht …' : state.connected ? 'Konto endgültig löschen' : 'Löschen geht nur mit Netz'}
              </Text>
            </Pressable>
            <Pressable role="button" testID="profile-delete-cancel" style={formStyles.chip} disabled={busy} onPress={close}>
              <Text style={formStyles.chipText}>Abbrechen</Text>
            </Pressable>
          </View>
          {failure !== null && (
            <Text style={formStyles.critical} testID="profile-delete-failure">
              {failure}
            </Text>
          )}
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  lines: {
    gap: 8,
  },
  line: {
    color: colors.muted,
    fontFamily: fonts.regular,
    fontSize: scale[1],
    lineHeight: 20,
  },
  start: {
    alignSelf: 'flex-start',
  },
  hint: {
    gap: 10,
    padding: 12,
    borderRadius: 12,
    backgroundColor: colors.surface2,
  },
  device: {
    gap: 10,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
  },
  deviceHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  deviceText: {
    flex: 1,
    gap: 2,
  },
  deviceName: {
    color: colors.ink,
    fontFamily: fonts.medium,
    fontSize: scale[2],
  },
  panelTitle: {
    color: colors.ink,
    fontFamily: fonts.heavy,
    fontSize: scale[3],
  },
  danger: {
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.critical,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  dangerText: {
    color: colors.critical,
    fontFamily: fonts.medium,
    fontSize: scale[2],
  },
});
