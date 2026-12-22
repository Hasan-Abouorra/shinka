import { useLocalSearchParams } from 'expo-router';
import { Text, View } from 'react-native';
import { useAccount } from '../../src/account/account';
import { LANGUAGE_BY_ID, languageOf, type LanguageRow } from '../../src/languages/data';
import { LanguageFormScreen } from '../../src/languages/language-form';
import { useRowsState } from '../../src/sync/hooks';
import type { SyncClient } from '../../src/sync/sync-client';
import { colors, fonts } from '../../src/ui/theme';

/** „Sprache bearbeiten“ (ADR 0024): Name, Code, Tagespensum und Ziel-Behaltensquote. */
export default function EditLanguageScreen() {
  const account = useAccount();
  const { id } = useLocalSearchParams<{ id: string }>();
  if (account.client === null || typeof id !== 'string') {
    return <View style={{ flex: 1, backgroundColor: colors.bg }} />;
  }
  return <EditLanguage client={account.client} id={id} />;
}

function EditLanguage({ client, id }: { client: SyncClient; id: string }) {
  const { rows, loaded } = useRowsState<LanguageRow>(client.database, LANGUAGE_BY_ID, [id]);
  const row = rows[0];
  if (!loaded) {
    return <View style={{ flex: 1, backgroundColor: colors.bg }} />;
  }
  if (row === undefined) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg, padding: 24 }}>
        <Text style={{ color: colors.muted, fontFamily: fonts.regular, fontSize: 14 }} testID="language-missing">
          Diese Sprache gibt es auf diesem Gerät nicht.
        </Text>
      </View>
    );
  }
  return <LanguageFormScreen key={row.id} client={client} language={languageOf(row)} prefill={{ name: null, cardsPerDay: null }} />;
}
