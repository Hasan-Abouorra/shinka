import { View } from 'react-native';
import { useAccount } from '../src/account/account';
import { OnboardingScreen } from '../src/onboarding/onboarding-screen';
import { colors } from '../src/ui/theme';

/** Kaltstart als eigener Screen (ADR 0041), erreichbar über die Karte „Willkommen“ auf Home. */
export default function Onboarding() {
  const account = useAccount();
  if (account.client === null) {
    return <View style={{ flex: 1, backgroundColor: colors.bg }} />;
  }
  return <OnboardingScreen client={account.client} />;
}
