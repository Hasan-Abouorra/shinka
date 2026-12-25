import { View } from 'react-native';
import { useAccount } from '../../src/account/account';
import { CampaignForm } from '../../src/campaigns/campaign-form';
import { colors } from '../../src/ui/theme';

/** „Neue Kampagne“ als Sheet (ADR 0037, Punkt 4). */
export default function NewCampaignScreen() {
  const account = useAccount();
  if (account.client === null) {
    return <View style={{ flex: 1, backgroundColor: colors.bg }} />;
  }
  return <CampaignForm client={account.client} />;
}
