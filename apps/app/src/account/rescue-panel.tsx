import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import type { ChangeSet } from '@shinka/sync';
import { saveChangeSet } from '../sync/save-file';
import type { SyncClient } from '../sync/sync-client';
import { colors, formStyles } from './styles';
import { changes, messageOf } from './text';

/** Gerettete Änderungen nach einer Abmeldung durch den Server übernehmen, sichern oder verwerfen. */
export function RescuePanel({ set, client, onDone }: { set: ChangeSet; client: SyncClient; onDone: () => void }) {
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
    <View style={formStyles.panel} testID="rescue-panel">
      <Text style={formStyles.sectionTitle} testID="rescue-count">
        {changes(set.changes.length)} gerettet
      </Text>
      <Text style={formStyles.muted}>Sie stammen aus der Zeit, bevor der Server dieses Gerät abgemeldet hat, und wurden nie hochgeladen.</Text>
      {result === null ? (
        <View style={formStyles.buttonRow}>
          <Pressable
            role="button"
            testID="rescue-apply"
            style={formStyles.button}
            disabled={busy}
            onPress={() =>
              void act(async () => {
                const { applied, skipped } = await client.applyRescued(set);
                return skipped === 0 ? `${changes(applied)} übernommen.` : `${changes(applied)} übernommen, ${skipped} übersprungen.`;
              })
            }
          >
            <Text style={formStyles.buttonText}>Übernehmen</Text>
          </Pressable>
          <Pressable
            role="button"
            testID="rescue-export"
            style={formStyles.chip}
            disabled={busy}
            onPress={() =>
              void act(async () => {
                await saveChangeSet(set);
                return 'Als Datei gesichert. Das Paket bleibt, bis du es übernimmst oder verwirfst.';
              })
            }
          >
            <Text style={formStyles.chipText}>Als Datei sichern</Text>
          </Pressable>
          <Pressable
            role="button"
            testID="rescue-discard"
            style={formStyles.chip}
            disabled={busy}
            onPress={() =>
              void act(async () => {
                await client.discardRescued();
                return null;
              })
            }
          >
            <Text style={[formStyles.chipText, { color: colors.critical }]}>Verwerfen</Text>
          </Pressable>
        </View>
      ) : (
        <View style={formStyles.buttonRow}>
          <Text style={formStyles.muted} testID="rescue-result">
            {result}
          </Text>
          <Pressable role="button" testID="rescue-close" style={formStyles.chip} onPress={onDone}>
            <Text style={formStyles.chipText}>Schließen</Text>
          </Pressable>
        </View>
      )}
    </View>
  );
}
