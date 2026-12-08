import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

/** Токен входа: в защищённом хранилище телефона (Keychain / Keystore), в браузере в localStorage. */
const KEY = 'crevo.token';
const web = Platform.OS === 'web';

export async function loadToken(): Promise<string | null> {
  if (web) return globalThis.localStorage?.getItem(KEY) ?? null;
  return SecureStore.getItemAsync(KEY);
}

export async function saveToken(token: string): Promise<void> {
  if (web) return void globalThis.localStorage?.setItem(KEY, token);
  await SecureStore.setItemAsync(KEY, token);
}

export async function deleteToken(): Promise<void> {
  if (web) return void globalThis.localStorage?.removeItem(KEY);
  await SecureStore.deleteItemAsync(KEY);
}

/** Профиль последнего входа: чтобы без интернета открыть приложение и скачанные видео. */
const ME_KEY = 'crevo.me';

export async function loadCachedMe(): Promise<string | null> {
  if (web) return globalThis.localStorage?.getItem(ME_KEY) ?? null;
  return SecureStore.getItemAsync(ME_KEY);
}

export async function saveCachedMe(json: string | null): Promise<void> {
  if (web) {
    if (json === null) globalThis.localStorage?.removeItem(ME_KEY);
    else globalThis.localStorage?.setItem(ME_KEY, json);
    return;
  }
  if (json === null) await SecureStore.deleteItemAsync(ME_KEY);
  else await SecureStore.setItemAsync(ME_KEY, json);
}
