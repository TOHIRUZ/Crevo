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
