import { router, useLocalSearchParams } from 'expo-router';
import { View } from 'react-native';
import { useAccount } from '../../src/account/account';
import { QuestDetails } from '../../src/quests/quest-details';
import { colors } from '../../src/ui/theme';

/**
 * Details einer Quest als eigener Screen, vor allem auf dem Smartphone. Auf Tablet und Desktop
 * stehen dieselben Details rechts neben Liste oder Board (ADR 0021).
 */
export default function QuestScreen() {
  const account = useAccount();
  const { id } = useLocalSearchParams<{ id: string }>();
  if (account.client === null || typeof id !== 'string') {
    return <View style={{ flex: 1, backgroundColor: colors.bg }} />;
  }
  return <QuestDetails client={account.client} id={id} onClose={back} />;
}

function back() {
  if (router.canGoBack()) {
    router.back();
  } else {
    router.replace('/quests');
  }
}
