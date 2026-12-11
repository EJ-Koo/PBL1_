import AsyncStorage from '@react-native-async-storage/async-storage';

import { WEB_SESSION_KEY as KEY } from './session-core';
export const sessionStorage = {
  getItem: () => AsyncStorage.getItem(KEY),
  setItem: (value: string) => AsyncStorage.setItem(KEY, value),
  removeItem: () => AsyncStorage.removeItem(KEY),
};

const APPLE_OAUTH_KEY = 'apple.oauth.pending';
export const appleOAuthStorage = {
  getItem: async () => window.sessionStorage.getItem(APPLE_OAUTH_KEY),
  setItem: async (value: string) => window.sessionStorage.setItem(APPLE_OAUTH_KEY, value),
  removeItem: async () => window.sessionStorage.removeItem(APPLE_OAUTH_KEY),
};
