import { t } from '../lib/i18n';
import { useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
} from 'react-native';
import { Button, ErrorBox, Field } from '../components/ui';
import { errorText } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useColors } from '../lib/theme';

/**
 * Удаление аккаунта прямо в приложении: требование App Store (5.1.1(v)) и Google Play
 * для приложений с регистрацией. После удаления выходим, экран входа откроется сам.
 */
export default function DeleteAccountScreen() {
  const c = useColors();
  const { me, deleteAccount } = useAuth();
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit() {
    if (!password) return setError(t('Введите пароль.'));
    setBusy(true);
    setError(null);
    try {
      await deleteAccount(password);
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  }

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: c.bg }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        contentContainerStyle={styles.wrap}
        keyboardShouldPersistTaps="handled"
      >
        <Text style={[styles.title, { color: c.text }]}>
          {t('Удалить аккаунт навсегда?')}
        </Text>
        <Text style={[styles.text, { color: c.text }]}>
          {t(
            'Аккаунт удалится и в приложении, и на сайте crevo.uz. Восстановить его нельзя.',
          )}
        </Text>
        <Text style={[styles.text, { color: c.muted }]}>
          {t(
            '• Все подписки закончатся сразу, без возврата за оставшиеся дни.\n• Привязанные карты будут отвязаны.\n• Имя и email будут стёрты.',
          )}
          {me?.creatorProfile
            ? t(
                '\n• Страница автора, посты и файлы будут удалены, подписчики потеряют доступ.',
              )
            : ''}
        </Text>
        <Field
          label={t('Пароль для подтверждения')}
          value={password}
          onChangeText={setPassword}
          secureTextEntry
          autoComplete="current-password"
          textContentType="password"
          onSubmitEditing={submit}
        />
        {error ? <ErrorBox text={error} /> : null}
        <Button
          title={t('Удалить аккаунт')}
          variant="danger"
          onPress={submit}
          loading={busy}
        />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  wrap: {
    padding: 24,
    gap: 16,
    maxWidth: 480,
    width: '100%',
    alignSelf: 'center',
  },
  title: { fontSize: 22, fontWeight: '700' },
  text: { fontSize: 15, lineHeight: 22 },
});
