import { Redirect } from 'expo-router';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useAccount } from '../src/account/account';
import { SignInForms } from '../src/account/sign-in-forms';
import { colors, fonts, scale, sigilFont } from '../src/ui/theme';

/** Anmeldung der App; Formulare wie in der Sync-Testansicht (E2, E7, ADR 0019). */
export default function SignInScreen() {
  const account = useAccount();
  if (account.phase === 'starting') {
    return <View style={styles.screen} />;
  }
  if (account.phase !== 'signed-out' || account.config === null) {
    return <Redirect href="/" />;
  }
  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.page} testID="sign-in">
      <View style={styles.brand}>
        <Text style={styles.title}>SHINKA</Text>
        <Text style={styles.kanji} accessibilityElementsHidden>
          進化
        </Text>
      </View>
      <Text style={styles.lead}>Melde dich an. Deine Quests bleiben auf dem Gerät und gleichen sich mit deinen anderen Geräten ab.</Text>
      <SignInForms config={account.config} notice={account.notice} onSignedIn={account.signedIn} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  page: {
    padding: 24,
    paddingTop: 72,
    gap: 18,
    maxWidth: 560,
    width: '100%',
    alignSelf: 'center',
  },
  brand: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 12,
  },
  title: {
    color: colors.ink,
    fontFamily: fonts.heavy,
    fontSize: scale[6],
  },
  kanji: {
    color: colors.muted,
    fontFamily: sigilFont,
    fontSize: scale[3],
  },
  lead: {
    color: colors.muted,
    fontFamily: fonts.regular,
    fontSize: scale[2],
    lineHeight: 24,
  },
});
