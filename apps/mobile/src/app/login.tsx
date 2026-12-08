import { t } from '../lib/i18n';
import { Link } from 'expo-router';
import { useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button, ErrorBox, Field } from '../components/ui';
import { errorText } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useColors } from '../lib/theme';

export default function Login() {
  const c = useColors();
  const { signIn } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit() {
    if (!email.trim() || !password)
      return setError(t('Введите email и пароль.'));
    setBusy(true);
    setError(null);
    try {
      await signIn(email.trim(), password);
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: c.bg }}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.wrap}
          keyboardShouldPersistTaps="handled"
        >
          <View style={{ gap: 8, marginBottom: 12 }}>
            <Text style={[styles.logo, { color: c.brand }]}>Crevo</Text>
            <Text style={[styles.title, { color: c.text }]}>{t('Вход')}</Text>
            <Text style={{ color: c.muted, fontSize: 15, lineHeight: 21 }}>
              {t(
                'Закрытые посты, фото и видео авторов, на которых вы подписаны.',
              )}
            </Text>
          </View>
          <Field
            label="Email"
            value={email}
            onChangeText={setEmail}
            autoCapitalize="none"
            autoComplete="email"
            keyboardType="email-address"
            textContentType="emailAddress"
            placeholder="you@example.com"
          />
          <Field
            label={t('Пароль')}
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            autoComplete="current-password"
            textContentType="password"
            onSubmitEditing={submit}
          />
          {error ? <ErrorBox text={error} /> : null}
          <Button title={t('Войти')} onPress={submit} loading={busy} />
          <Link
            href="/signup"
            style={StyleSheet.flatten([styles.link, { color: c.brand }])}
          >
            {t('Нет аккаунта? Зарегистрироваться')}
          </Link>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flexGrow: 1,
    justifyContent: 'center',
    padding: 24,
    gap: 16,
    maxWidth: 480,
    width: '100%',
    alignSelf: 'center',
  },
  logo: { fontSize: 22, fontWeight: '800', letterSpacing: -0.5 },
  title: { fontSize: 30, fontWeight: '700' },
  link: { textAlign: 'center', fontSize: 15, paddingVertical: 8 },
});
