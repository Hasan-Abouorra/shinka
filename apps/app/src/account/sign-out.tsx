import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import type { SignOutReport } from '@shinka/sync';
import { saveChangeSet } from '../sync/save-file';
import type { SyncClient } from '../sync/sync-client';
import { colors, formStyles } from './styles';
import { changes, messageOf } from './text';

function signedOutMessage(report: SignOutReport): string | null {
  return report.serverSignedOut
    ? null
    : 'Abgemeldet. Der Server war nicht erreichbar; dort läuft das Gerät nach 180 Tagen ohne Kontakt ab.';
}

/**
 * Abmelden (ADR 0012, Punkt 4): Wartet noch etwas auf den Upload, bietet die App an, es erst
 * hochzuladen oder als Datei zu sichern. Verwerfen geht nur ausdrücklich.
 */
export function SignOut({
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
      <Pressable role="button" testID="sign-out" style={formStyles.secondaryButton} disabled={busy} onPress={() => void start()}>
        <Text style={formStyles.secondaryButtonText}>Abmelden und lokale Daten löschen</Text>
      </Pressable>
    );
  }
  return (
    <View style={formStyles.panel} testID="sign-out-panel">
      <Text style={formStyles.sectionTitle} testID="sign-out-pending">
        {changes(pending)} noch nicht hochgeladen
      </Text>
      <Text style={formStyles.muted}>
        Lade sie vor dem Abmelden hoch oder sichere sie als Datei. Beim Abmelden verschwinden alle lokalen Daten dieses Kontos.
      </Text>
      <View style={formStyles.buttonRow}>
        <Pressable
            role="button"
          testID="sign-out-upload"
          style={[formStyles.button, (!connected || busy) && formStyles.disabled]}
          disabled={!connected || busy}
          onPress={() => void uploadFirst()}
        >
          <Text style={formStyles.buttonText}>{connected ? 'Hochladen und abmelden' : 'Hochladen geht nur mit Netz'}</Text>
        </Pressable>
        <Pressable role="button" testID="sign-out-export" style={formStyles.chip} disabled={busy} onPress={() => void exportFirst()}>
          <Text style={formStyles.chipText}>Als Datei sichern</Text>
        </Pressable>
      </View>
      {exported && (
        <Text style={formStyles.muted} testID="sign-out-exported">
          Als Datei gesichert.
        </Text>
      )}
      {failure !== null && (
        <Text style={formStyles.critical} testID="sign-out-failure">
          {failure}
        </Text>
      )}
      <View style={formStyles.buttonRow}>
        <Pressable role="button" testID="sign-out-discard" style={formStyles.chip} disabled={busy} onPress={() => void finish()}>
          <Text style={[formStyles.chipText, { color: colors.critical }]}>
            {exported ? 'Abmelden' : 'Verwerfen und abmelden'}
          </Text>
        </Pressable>
        <Pressable role="button" testID="sign-out-cancel" style={formStyles.chip} disabled={busy} onPress={() => setPending(null)}>
          <Text style={formStyles.chipText}>Abbrechen</Text>
        </Pressable>
      </View>
    </View>
  );
}
