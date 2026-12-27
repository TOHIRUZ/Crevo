import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  REPORT_REASONS,
  REPORT_REASON_LABELS,
  type ReportReason,
} from '@crevo/shared';
import { api, errorText } from '../lib/api';
import { t } from '../lib/i18n';
import { useColors } from '../lib/theme';

export type ReportTarget =
  | { postId: string }
  | { commentId: string }
  | { creatorId: string }
  | { messageId: string };

/**
 * Окно «Пожаловаться» снизу экрана: причина и пояснение. Жалобы разбирает админ на сайте.
 * Магазины приложений требуют такую возможность для контента пользователей.
 */
export function ReportSheet({
  target,
  onClose,
}: {
  target: ReportTarget | null;
  onClose: () => void;
}) {
  const c = useColors();
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [details, setDetails] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function close() {
    setReason(null);
    setDetails('');
    setDone(false);
    setError(null);
    onClose();
  }

  async function send() {
    if (!target || !reason) return;
    setBusy(true);
    setError(null);
    try {
      await api('/reports', { body: { ...target, reason, details } });
      setDone(true);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      visible={target !== null}
      transparent
      animationType="slide"
      onRequestClose={close}
    >
      <Pressable style={styles.backdrop} onPress={close} />
      <View style={[styles.sheet, { backgroundColor: c.surface, borderColor: c.line }]}>
        {done ? (
          <>
            <Ionicons name="checkmark-circle" size={36} color={c.brand} />
            <Text style={[styles.title, { color: c.text }]}>
              {t('Спасибо, жалоба отправлена')}
            </Text>
            <Text style={{ color: c.muted, fontSize: 14 }}>
              {t('Модераторы проверят её. Если нарушение подтвердится, контент скроют.')}
            </Text>
            <Pressable style={[styles.primary, { backgroundColor: c.brand }]} onPress={close}>
              <Text style={styles.primaryText}>{t('Закрыть')}</Text>
            </Pressable>
          </>
        ) : (
          <>
            <Text style={[styles.title, { color: c.text }]}>{t('Пожаловаться')}</Text>
            <Text style={{ color: c.muted, fontSize: 14 }}>
              {target && 'messageId' in target
                ? t('Модератор увидит это сообщение. Остальная переписка останется личной.')
                : t('Что не так? Жалоба анонимна: автор не узнает, кто её отправил.')}
            </Text>
            {REPORT_REASONS.map((r) => (
              <Pressable
                key={r}
                onPress={() => setReason(r)}
                accessibilityRole="radio"
                accessibilityState={{ checked: reason === r }}
                style={[
                  styles.reason,
                  { borderColor: reason === r ? c.brand : c.lineStrong },
                ]}
              >
                <Ionicons
                  name={reason === r ? 'radio-button-on' : 'radio-button-off'}
                  size={18}
                  color={reason === r ? c.brand : c.muted}
                />
                <Text style={{ color: c.text, fontSize: 15 }}>
                  {t(REPORT_REASON_LABELS[r])}
                </Text>
              </Pressable>
            ))}
            <TextInput
              value={details}
              onChangeText={setDetails}
              maxLength={1000}
              multiline
              placeholder={t('Подробности (необязательно)')}
              placeholderTextColor={c.muted}
              style={[styles.input, { color: c.text, borderColor: c.lineStrong }]}
            />
            {error && <Text style={{ color: c.danger }}>{error}</Text>}
            <Pressable
              disabled={!reason || busy}
              onPress={() => void send()}
              style={[
                styles.primary,
                { backgroundColor: c.brand, opacity: !reason || busy ? 0.5 : 1 },
              ]}
            >
              {busy ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Text style={styles.primaryText}>{t('Отправить')}</Text>
              )}
            </Pressable>
          </>
        )}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(10,8,16,0.5)' },
  sheet: {
    gap: 10,
    padding: 20,
    paddingBottom: 36,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
  },
  title: { fontSize: 19, fontWeight: '700' },
  reason: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 12,
    borderWidth: 1.5,
  },
  input: {
    minHeight: 64,
    padding: 10,
    borderRadius: 12,
    borderWidth: 1.5,
    fontSize: 14,
    textAlignVertical: 'top',
  },
  primary: {
    height: 46,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  primaryText: { color: '#fff', fontWeight: '700', fontSize: 15 },
});
