import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type TextInputProps,
} from 'react-native';
import { useColors } from '../lib/theme';

export function Button({
  title,
  onPress,
  loading,
  variant = 'primary',
}: {
  title: string;
  onPress: () => void;
  loading?: boolean;
  variant?: 'primary' | 'secondary' | 'danger';
}) {
  const c = useColors();
  const primary = variant !== 'secondary';
  return (
    <Pressable
      accessibilityRole="button"
      disabled={loading}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        primary
          ? { backgroundColor: variant === 'danger' ? c.danger : c.brand }
          : { borderWidth: 1, borderColor: c.lineStrong },
        { opacity: pressed || loading ? 0.7 : 1 },
      ]}
    >
      {loading ? (
        <ActivityIndicator color={primary ? c.onBrand : c.text} />
      ) : (
        <Text
          style={[styles.buttonText, { color: primary ? c.onBrand : c.text }]}
        >
          {title}
        </Text>
      )}
    </Pressable>
  );
}

export function Field({ label, ...props }: TextInputProps & { label: string }) {
  const c = useColors();
  return (
    <View style={{ gap: 6 }}>
      <Text style={{ color: c.muted, fontSize: 14 }}>{label}</Text>
      <TextInput
        placeholderTextColor={c.muted}
        {...props}
        style={[
          styles.input,
          {
            color: c.text,
            borderColor: c.lineStrong,
            backgroundColor: c.surface,
          },
        ]}
      />
    </View>
  );
}

export function ErrorBox({ text }: { text: string }) {
  const c = useColors();
  return (
    <View style={[styles.errorBox, { backgroundColor: c.dangerBg }]}>
      <Text style={{ color: c.danger, fontSize: 15 }}>{text}</Text>
    </View>
  );
}

export function Loading() {
  const c = useColors();
  return (
    <View style={styles.center}>
      <ActivityIndicator color={c.brand} />
    </View>
  );
}

export function Message({
  title,
  text,
  action,
}: {
  title: string;
  text?: string;
  action?: React.ReactNode;
}) {
  const c = useColors();
  return (
    <View style={[styles.center, { gap: 8, padding: 32 }]}>
      <Text
        style={{
          color: c.text,
          fontSize: 18,
          fontWeight: '600',
          textAlign: 'center',
        }}
      >
        {title}
      </Text>
      {text ? (
        <Text
          style={{
            color: c.muted,
            fontSize: 15,
            textAlign: 'center',
            lineHeight: 21,
          }}
        >
          {text}
        </Text>
      ) : null}
      {action ? (
        <View style={{ marginTop: 12, alignSelf: 'stretch' }}>{action}</View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  button: {
    height: 50,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 20,
  },
  buttonText: { fontSize: 16, fontWeight: '600' },
  input: {
    height: 50,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    fontSize: 16,
  },
  errorBox: { borderRadius: 12, padding: 12 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
});
