import { useLocalSearchParams } from 'expo-router';
import { View } from 'react-native';
import { useAccount } from '../../src/account/account';
import { CampaignScreen } from '../../src/campaigns/campaign-screen';
import { colors } from '../../src/ui/theme';

/** Eine Kampagne mit ihren Missionen; `none` sammelt Missionen ohne Kampagne (ADR 0037, Punkte 5 und 12). */
export default function CampaignRoute() {
  const account = useAccount();
  const { id } = useLocalSearchParams<{ id: string }>();
  if (account.client === null || typeof id !== 'string') {
    return <View style={{ flex: 1, backgroundColor: colors.bg }} />;
  }
  return <CampaignScreen key={id} client={account.client} id={id} />;
}
