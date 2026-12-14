import AsyncStorage from '@react-native-async-storage/async-storage';
import type { AuthUser } from '../features/auth/auth.types';

// Expo exposes platform UUID implementations on native and web. Only the
// fingerprint and random command key are persisted, never the form contents.
const namespace = 'd1ee37a7-b75c-4425-bd4f-1361762aa083';
const pending = new Map<string, Promise<unknown>>();

export function runRetryableCommand<T>(
  user: Pick<AuthUser, 'id' | 'icdId'>,
  path: string,
  body: object,
  send: (key: string) => Promise<T>,
): Promise<T> {
  const identity = [process.env.EXPO_PUBLIC_API_BASE_URL, user.icdId, user.id, path, body];
  const fingerprint = 'icd.command.v1.' + globalThis.expo.uuidv5(JSON.stringify(identity), namespace);
  const active = pending.get(fingerprint);
  if (active) return active as Promise<T>;

  const attempt = (async () => {
    let key = await AsyncStorage.getItem(fingerprint);
    if (!key) {
      key = globalThis.expo.uuidv4();
      await AsyncStorage.setItem(fingerprint, key);
    }
    const receipt = await send(key);
    // A lost response or failed cleanup can safely replay the server receipt.
    await AsyncStorage.removeItem(fingerprint).catch(() => {});
    return receipt;
  })().finally(() => pending.delete(fingerprint));
  pending.set(fingerprint, attempt);
  return attempt;
}
