import { t, fmtDate } from '../lib/i18n';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import type { PollView } from '@crevo/shared';
import { api, errorText } from '../lib/api';
import { plural } from '../lib/format';
import { useColors } from '../lib/theme';

/**
 * Опрос автора в посте или курсе. Итоги видны после голоса или когда опрос закрыт.
 * Создают опросы на сайте (в студии); в приложении только голосуют.
 */
export function PollCard({ poll: initial }: { poll: PollView }) {
  const c = useColors();
  const [poll, setPoll] = useState(initial);
  const [picked, setPicked] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const voted = poll.options.some((o) => o.mine);
  const showResults = poll.voters !== null && (!poll.canVote || voted);
  const total = poll.options.reduce((n, o) => n + (o.votes ?? 0), 0);

  async function vote(optionIds: string[]) {
    setBusy(true);
    try {
      setPoll(
        await api<PollView>(`/polls/${poll.id}/vote`, {
          method: 'PUT',
          body: { optionIds },
        }),
      );
      setPicked([]);
    } catch (err) {
      Alert.alert(t('Не получилось'), errorText(err));
    } finally {
      setBusy(false);
    }
  }

  function choose(id: string) {
    if (!poll.canVote || busy) return;
    if (!poll.multiple) return void vote([id]);
    setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  }

  const status = poll.closed
    ? t('Опрос закрыт')
    : poll.closesAt
      ? t(
          'До {0}',
          fmtDate(poll.closesAt, {
            day: 'numeric',
            month: 'long',
            hour: '2-digit',
            minute: '2-digit',
          }),
        )
      : poll.multiple
        ? t('Можно выбрать несколько')
        : t('Один ответ');

  return (
    <View
      style={[
        styles.card,
        { backgroundColor: c.surfaceAlt, borderColor: c.line },
      ]}
    >
      <View style={styles.head}>
        <View style={[styles.badge, { backgroundColor: c.brand }]}>
          <Text style={styles.badgeText}>{t('Опрос')}</Text>
        </View>
        <Text style={[styles.small, { color: c.muted }]}>{status}</Text>
        {busy && <ActivityIndicator size="small" color={c.brand} />}
      </View>
      <Text style={[styles.question, { color: c.text }]}>{poll.question}</Text>
      {poll.options.map((o) => {
        const pct = total ? Math.round(((o.votes ?? 0) / total) * 100) : 0;
        const on = picked.includes(o.id);
        return (
          <Pressable
            key={o.id}
            onPress={() => choose(o.id)}
            disabled={!poll.canVote || busy}
            accessibilityRole="button"
            accessibilityState={{ selected: o.mine || on }}
            style={[
              styles.option,
              {
                borderColor: o.mine || on ? c.brand : c.line,
                backgroundColor: c.surface,
              },
            ]}
          >
            {showResults && (
              <View
                style={[
                  styles.bar,
                  {
                    width: `${pct}%`,
                    backgroundColor: c.brand + (o.mine ? '40' : '22'),
                  },
                ]}
              />
            )}
            {!showResults && (
              <Ionicons
                name={
                  poll.multiple
                    ? on
                      ? 'checkbox'
                      : 'square-outline'
                    : 'radio-button-off'
                }
                size={20}
                color={on ? c.brand : c.muted}
              />
            )}
            <Text style={[styles.optionText, { color: c.text }]}>
              {o.mine ? '✓ ' : ''}
              {o.text}
            </Text>
            {showResults && (
              <Text style={[styles.pct, { color: c.text }]}>{pct}%</Text>
            )}
          </Pressable>
        );
      })}
      <View style={styles.foot}>
        {poll.voters !== null && (
          <Text style={[styles.small, { color: c.muted }]}>
            {poll.voters}{' '}
            {plural(poll.voters, t('голос'), t('голоса'), t('голосов'))}
          </Text>
        )}
        {poll.multiple && picked.length > 0 && (
          <Pressable
            onPress={() => void vote(picked)}
            disabled={busy}
            style={[styles.btn, { backgroundColor: c.brand }]}
          >
            <Text style={styles.btnText}>{t('Проголосовать')}</Text>
          </Pressable>
        )}
        {voted && poll.canVote && (
          <Pressable onPress={() => void vote([])} disabled={busy} hitSlop={8}>
            <Text style={[styles.link, { color: c.brand }]}>
              {t('Отменить голос')}
            </Text>
          </Pressable>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: 10,
    padding: 14,
    borderRadius: 16,
    borderWidth: 1,
  },
  head: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  badge: { paddingHorizontal: 9, paddingVertical: 3, borderRadius: 99 },
  badgeText: { color: '#fff', fontSize: 12, fontWeight: '800' },
  small: { fontSize: 13 },
  question: { fontSize: 17, fontWeight: '800', lineHeight: 22 },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 46,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1.5,
    overflow: 'hidden',
  },
  bar: { position: 'absolute', left: 0, top: 0, bottom: 0 },
  optionText: { flex: 1, fontSize: 15, fontWeight: '600' },
  pct: { fontSize: 14, fontWeight: '800' },
  foot: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    flexWrap: 'wrap',
  },
  btn: { paddingHorizontal: 16, paddingVertical: 8, borderRadius: 99 },
  btnText: { color: '#fff', fontWeight: '800' },
  link: { fontWeight: '700' },
});
