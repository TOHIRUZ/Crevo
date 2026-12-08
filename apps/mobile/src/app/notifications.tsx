import { t } from '../lib/i18n';
import type { NotificationSettings } from '@crevo/shared';
import { useCallback, useEffect, useState } from 'react';
import {
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import { Avatar } from '../components/Avatar';
import { ErrorBox, Loading } from '../components/ui';
import { api, errorText } from '../lib/api';
import {
  type PushPermission,
  pushPermission,
  registerForPush,
} from '../lib/push';
import { useColors } from '../lib/theme';

/** Настройки пушей: общий выключатель, разрешение телефона и колокольчики по авторам. */
export default function NotificationsScreen() {
  const c = useColors();
  const [settings, setSettings] = useState<NotificationSettings | null>(null);
  const [permission, setPermission] = useState<PushPermission | null>(null);
  const [error, setError] = useState<unknown>(null);

  const load = useCallback(async () => {
    try {
      setPermission(await pushPermission());
      setSettings(await api<NotificationSettings>('/me/notifications'));
    } catch (err) {
      setError(err);
    }
  }, []);
  useEffect(() => void load(), [load]);

  async function togglePush(push: boolean) {
    if (!settings) return;
    setSettings({ ...settings, push: { ...settings.push, enabled: push } });
    try {
      setSettings(
        await api<NotificationSettings>('/me/notifications', {
          method: 'PATCH',
          body: { push },
        }),
      );
      if (push) setPermission(await registerForPush());
    } catch (err) {
      setError(err);
      void load();
    }
  }

  async function toggleCreator(creatorId: string, enabled: boolean) {
    if (!settings) return;
    setSettings({
      ...settings,
      creators: settings.creators.map((x) =>
        x.creatorId === creatorId ? { ...x, enabled } : x,
      ),
    });
    try {
      await api(`/me/notifications/creators/${creatorId}`, {
        method: 'PUT',
        body: { enabled },
      });
    } catch (err) {
      setError(err);
      void load();
    }
  }

  if (!settings)
    return error ? <ErrorBox text={errorText(error)} /> : <Loading />;
  const on = settings.push.enabled;
  return (
    <ScrollView
      style={{ backgroundColor: c.bg }}
      contentContainerStyle={styles.wrap}
    >
      {error ? <ErrorBox text={errorText(error)} /> : null}
      <Row
        title={t('Новые посты')}
        text={t('Пуш, когда автор, на которого вы подписаны, публикует пост.')}
        value={on}
        onChange={(v) => void togglePush(v)}
      />
      {on && permission === 'denied' ? (
        <Pressable
          onPress={() => void Linking.openSettings()}
          style={[styles.note, { backgroundColor: c.dangerBg }]}
        >
          <Text style={{ color: c.text, fontSize: 14, lineHeight: 20 }}>
            {t(
              'Уведомления запрещены в настройках телефона. Нажмите, чтобы открыть настройки и разрешить их для Crevo.',
            )}
          </Text>
        </Pressable>
      ) : null}
      {permission === 'unsupported' ? (
        <Text style={{ color: c.muted, fontSize: 13 }}>
          {t('На этом устройстве пуши не приходят (симулятор или браузер).')}
        </Text>
      ) : null}

      <Text style={[styles.section, { color: c.muted }]}>{t('АВТОРЫ')}</Text>
      {settings.creators.length === 0 ? (
        <Text style={{ color: c.muted, fontSize: 15 }}>
          {t('Здесь появятся авторы, на которых вы подписаны.')}
        </Text>
      ) : (
        settings.creators.map((cr) => (
          <View
            key={cr.creatorId}
            style={[
              styles.creator,
              { borderColor: c.line, opacity: on ? 1 : 0.5 },
            ]}
          >
            <Avatar name={cr.displayName} url={cr.avatarUrl} size={40} />
            <View style={{ flex: 1 }}>
              <Text style={{ color: c.text, fontSize: 16, fontWeight: '600' }}>
                {cr.displayName}
              </Text>
              <Text style={{ color: c.muted, fontSize: 13 }}>@{cr.handle}</Text>
            </View>
            <Switch
              value={cr.enabled}
              disabled={!on}
              onValueChange={(v) => void toggleCreator(cr.creatorId, v)}
              trackColor={{ true: c.brand }}
              accessibilityLabel={t('Уведомления от {0}', cr.displayName)}
            />
          </View>
        ))
      )}
    </ScrollView>
  );
}

function Row({
  title,
  text,
  value,
  onChange,
}: {
  title: string;
  text: string;
  value: boolean;
  onChange: (v: boolean) => void;
}) {
  const c = useColors();
  return (
    <View
      style={[
        styles.row,
        { borderColor: c.line, backgroundColor: c.surfaceAlt },
      ]}
    >
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={{ color: c.text, fontSize: 16, fontWeight: '600' }}>
          {title}
        </Text>
        <Text style={{ color: c.muted, fontSize: 13, lineHeight: 18 }}>
          {text}
        </Text>
      </View>
      <Switch
        value={value}
        onValueChange={onChange}
        trackColor={{ true: c.brand }}
        accessibilityLabel={title}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    padding: 16,
    gap: 12,
    maxWidth: 560,
    width: '100%',
    alignSelf: 'center',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderWidth: 1,
    borderRadius: 14,
    padding: 14,
  },
  note: { borderRadius: 12, padding: 12 },
  section: {
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.6,
    marginTop: 12,
  },
  creator: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 10,
    borderBottomWidth: 1,
  },
});
