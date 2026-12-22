import { Pressable, Text, TextInput, View } from 'react-native';
import { colors } from '../../ui/theme';
import { styles } from './styles';

/** Beschriftetes Eingabefeld der Wissens-Lens. */
export function Field({
  label,
  value,
  onChange,
  testID,
  placeholder,
  numeric = false,
  multiline = false,
  onSubmit,
}: {
  label: string;
  value: string;
  onChange: (text: string) => void;
  testID: string;
  placeholder?: string;
  numeric?: boolean;
  multiline?: boolean;
  onSubmit?: () => void;
}) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        testID={testID}
        accessibilityLabel={label}
        value={value}
        onChangeText={onChange}
        onSubmitEditing={onSubmit}
        keyboardType={numeric ? 'number-pad' : 'default'}
        multiline={multiline}
        placeholder={placeholder}
        placeholderTextColor={colors.muted}
        style={[styles.input, multiline && styles.multiline]}
      />
    </View>
  );
}

/** Auswahl-Chip; `radio` für eine Wahl aus mehreren, sonst zum An- und Abwählen. */
export function Chip({
  label,
  selected,
  onPress,
  testID,
  radio = false,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
  testID: string;
  radio?: boolean;
}) {
  return (
    <Pressable
      role={radio ? 'radio' : 'checkbox'}
      aria-checked={selected}
      testID={testID}
      accessibilityLabel={label}
      style={[styles.chipButton, selected && styles.chipSelected]}
      onPress={onPress}
    >
      <Text style={styles.chipText} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}
