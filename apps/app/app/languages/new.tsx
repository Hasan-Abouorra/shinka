import { useLocalSearchParams } from 'expo-router';
import { View } from 'react-native';
import { useAccount } from '../../src/account/account';
import { LanguageFormScreen } from '../../src/languages/language-form';
import { colors } from '../../src/ui/theme';

/** „Sprache anlegen“ (ADR 0024); die Schnellerfassung übergibt erkannten Namen und Tagespensum. */
export default function NewLanguageScreen() {
  const account = useAccount();
  const { name, cards } = useLocalSearchParams<{ name?: string; cards?: string }>();
  if (account.client === null) {
    return <View style={{ flex: 1, backgroundColor: colors.bg }} />;
  }
  const cardsPerDay = typeof cards === 'string' && /^\d{1,3}$/.test(cards) ? Number(cards) : null;
  return (
    <LanguageFormScreen
      client={account.client}
      language={null}
      prefill={{ name: typeof name === 'string' && name.trim() !== '' ? name : null, cardsPerDay }}
    />
  );
}
