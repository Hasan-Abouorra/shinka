import { useLocalSearchParams } from 'expo-router';
import { View } from 'react-native';
import { useAccount } from '../../src/account/account';
import { MissionScreen } from '../../src/campaigns/mission-screen';
import { colors } from '../../src/ui/theme';

/** Eine Mission mit ihren Quests (ADR 0037, Punkt 6). */
export default function MissionRoute() {
  const account = useAccount();
  const { id } = useLocalSearchParams<{ id: string }>();
  if (account.client === null || typeof id !== 'string') {
    return <View style={{ flex: 1, backgroundColor: colors.bg }} />;
  }
  return <MissionScreen key={id} client={account.client} id={id} />;
}
