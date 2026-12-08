import { LANG_NAMES, LANGS } from '@crevo/shared';
import { t, useLang } from '../../lib/i18n';
import Constants from 'expo-constants';
import { router } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Avatar } from '../../components/Avatar';
import { Button } from '../../components/ui';
import { useAuth } from '../../lib/auth';
import { useColors } from '../../lib/theme';

export default function AccountScreen() {
  const c = useColors();
  const { me, signOut } = useAuth();
  if (!me) return null;
  return (
    <ScrollView
      style={{ backgroundColor: c.bg }}
      contentContainerStyle={styles.wrap}
    >
      <View style={styles.head}>
        <Avatar name={me.user.displayName} url={null} size={72} />
        <Text style={[styles.name, { color: c.text }]}>
          {me.user.displayName}
        </Text>
        <Text style={{ color: c.muted, fontSize: 15 }}>{me.user.email}</Text>
        {me.creatorProfile ? (
          <Text style={{ color: c.muted, fontSize: 15 }}>
            {t('Страница автора: @{0}', me.creatorProfile.handle)}
          </Text>
        ) : null}
      </View>
      <View
        style={[
          styles.card,
          { borderColor: c.line, backgroundColor: c.surfaceAlt },
        ]}
      >
        <Text style={{ color: c.text, fontSize: 15, lineHeight: 21 }}>
          {t('Один аккаунт для приложения и сайта crevo.uz.')}
        </Text>
      </View>
      <Button
        title={t('Мои подписки')}
        variant="secondary"
        onPress={() => router.push('/subscriptions')}
      />
      <LangPicker />
      <Button
        title={t('Уведомления')}
        variant="secondary"
        onPress={() => router.push('/notifications')}
      />
      <Button
        title={t('Выйти')}
        variant="secondary"
        onPress={() => void signOut()}
      />
      <Pressable
        accessibilityRole="button"
        onPress={() => router.push('/delete-account')}
        style={{ alignSelf: 'center', padding: 8 }}
      >
        <Text
          style={{
            color: c.muted,
            fontSize: 14,
            textDecorationLine: 'underline',
          }}
        >
          {t('Удалить аккаунт')}
        </Text>
      </Pressable>
      <Text style={{ color: c.muted, fontSize: 12, textAlign: 'center' }}>
        Crevo {Constants.expoConfig?.version ?? ''}
      </Text>
    </ScrollView>
  );
}

/** Язык приложения: Русский / O'zbekcha. */
function LangPicker() {
  const c = useColors();
  const { lang, setLang } = useLang();
  return (
    <View style={[styles.langRow, { borderColor: c.line }]}>
      {LANGS.map((l) => (
        <Pressable
          key={l}
          onPress={() => setLang(l)}
          accessibilityRole="button"
          accessibilityState={{ selected: l === lang }}
          style={[styles.langBtn, l === lang && { backgroundColor: c.brand }]}
        >
          <Text
            style={{
              color: l === lang ? c.onBrand : c.text,
              fontWeight: '700',
              fontSize: 15,
            }}
          >
            {LANG_NAMES[l]}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  langRow: {
    flexDirection: 'row',
    borderWidth: 1,
    borderRadius: 12,
    padding: 4,
    gap: 4,
  },
  langBtn: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 10,
    borderRadius: 9,
  },
  wrap: {
    padding: 20,
    gap: 20,
    maxWidth: 560,
    width: '100%',
    alignSelf: 'center',
  },
  head: { alignItems: 'center', gap: 6, paddingTop: 12 },
  name: { fontSize: 22, fontWeight: '700', marginTop: 6 },
  card: { borderWidth: 1, borderRadius: 14, padding: 14 },
});
