import * as SecureStore from 'expo-secure-store';

const KEY = 'star2day.session.v1';
export const sessionStorage = {
  getItem: () => SecureStore.getItemAsync(KEY),
  setItem: (value: string) => SecureStore.setItemAsync(KEY, value),
  removeItem: () => SecureStore.deleteItemAsync(KEY),
};

const APPLE_OAUTH_KEY = 'apple.oauth.pending';
let appleOAuthWrite = Promise.resolve();

function writeAppleOAuth(update: () => Promise<void>) {
  appleOAuthWrite = appleOAuthWrite.catch(() => {}).then(update);
  return appleOAuthWrite;
}

export const appleOAuthStorage = {
  getItem: () => appleOAuthWrite.then(() => SecureStore.getItemAsync(APPLE_OAUTH_KEY)),
  setItem: (value: string) => writeAppleOAuth(() => SecureStore.setItemAsync(APPLE_OAUTH_KEY, value)),
  removeItem: () => writeAppleOAuth(() => SecureStore.deleteItemAsync(APPLE_OAUTH_KEY)),
};
