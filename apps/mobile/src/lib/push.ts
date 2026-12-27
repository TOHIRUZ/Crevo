import { t } from './i18n';
import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import { useEffect, useRef } from 'react';
import { Platform } from 'react-native';
import type {
  HomeworkPushData,
  LivePushData,
  MessagePushData,
  PostPushData,
  ReplyPushData,
  SubscriptionPushData,
} from '@crevo/shared';
import { api } from './api';
import { currentLang } from './i18n';

/**
 * Пуш-уведомления о новых постах. Токен Expo Push отправляем на сервер после входа
 * и снимаем при выходе. На вебе и в симуляторе пушей нет.
 */

/** id проекта в EAS: нужен для токена Expo Push. */
const EAS_PROJECT_ID =
  Constants.expoConfig?.extra?.eas?.projectId ??
  Constants.easConfig?.projectId ??
  '493595a9-401e-4a30-8337-3a20125672b2';

const supported = Platform.OS === 'ios' || Platform.OS === 'android';

if (supported) {
  // Уведомление, пришедшее при открытом приложении, тоже показываем.
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: false,
      shouldSetBadge: false,
    }),
  });
}

let registeredToken: string | null = null;

export type PushPermission =
  'granted' | 'denied' | 'undetermined' | 'unsupported';

export async function pushPermission(): Promise<PushPermission> {
  if (!supported || !Device.isDevice) return 'unsupported';
  const { status } = await Notifications.getPermissionsAsync();
  return status;
}

/**
 * Спросить разрешение (если ещё не спрашивали), получить токен и сообщить его серверу.
 * Возвращает итоговое разрешение. Ошибки сети не мешают работе приложения.
 */
export async function registerForPush(): Promise<PushPermission> {
  if (!supported || !Device.isDevice) return 'unsupported';
  if (Platform.OS === 'android') {
    // Канал должен существовать до запроса разрешения (Android 13+).
    await Notifications.setNotificationChannelAsync('new-posts', {
      name: t('Новые посты'),
      importance: Notifications.AndroidImportance.DEFAULT,
    });
  }
  let { status } = await Notifications.getPermissionsAsync();
  if (status === 'undetermined') {
    ({ status } = await Notifications.requestPermissionsAsync());
  }
  if (status !== 'granted') return status;
  try {
    const { data: token } = await Notifications.getExpoPushTokenAsync({
      projectId: EAS_PROJECT_ID,
    });
    await api('/me/push-devices', {
      body: { token, platform: Platform.OS, lang: currentLang() },
    });
    registeredToken = token;
  } catch {
    // Нет сети или сервис Expo недоступен: попробуем при следующем запуске.
  }
  return status;
}

/** Перед выходом из аккаунта: на этот телефон пуши для этого аккаунта больше не нужны. */
export async function unregisterPush() {
  const token = registeredToken;
  registeredToken = null;
  if (!token) return;
  await api('/me/push-devices', { method: 'DELETE', body: { token } }).catch(
    () => undefined,
  );
}

/** Нажатие на уведомление открывает пост. Работает и при запуске приложения из уведомления. */
export function useOpenFromPush(enabled: boolean) {
  const response = Notifications.useLastNotificationResponse();
  const handled = useRef<string | null>(null);
  useEffect(() => {
    if (!enabled || !response) return;
    const id = response.notification.request.identifier;
    if (handled.current === id) return;
    handled.current = id;
    const data = response.notification.request.content.data as
      | Partial<PostPushData>
      | Partial<HomeworkPushData>
      | Partial<LivePushData>
      | Partial<SubscriptionPushData>
      | Partial<MessagePushData>
      | undefined;
    if (data?.type === 'new_post' && data.postId) {
      router.push(`/post/${data.postId}`);
    } else if (data?.type === 'homework_reviewed' && data.lessonId) {
      router.push(`/lesson/${data.lessonId}`);
    } else if (data?.type === 'live' && data.liveId) {
      router.push(`/live/${data.liveId}`);
    } else if (data?.type === 'subscription') {
      if (data.open === 'creator' && data.handle)
        router.push(`/c/${data.handle}`);
      else router.push('/subscriptions');
    } else if (data?.type === 'message' && data.conversationId) {
      router.push(`/chat/${data.conversationId}`);
    }
  }, [enabled, response]);
}
