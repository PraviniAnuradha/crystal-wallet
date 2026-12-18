import {
  DemoWalletApi,
  type BiometricAuthenticator,
  type SecureStorage,
  type WalletApi,
} from '@crystal/client';
import * as LocalAuthentication from 'expo-local-authentication';
import * as SecureStore from 'expo-secure-store';

/**
 * iOS Keychain / Android Keystore. WHEN_UNLOCKED_THIS_DEVICE_ONLY means the data is
 * never included in backups or restored to another phone.
 */
const options: SecureStore.SecureStoreOptions = {
  keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
};
const safeKey = (k: string) => k.replace(/[^\w.-]/g, '_'); // SecureStore allows [A-Za-z0-9._-]

export const secureStorage: SecureStorage = {
  get: (k) => SecureStore.getItemAsync(safeKey(k), options),
  set: (k, v) => SecureStore.setItemAsync(safeKey(k), v, options),
  delete: (k) => SecureStore.deleteItemAsync(safeKey(k), options),
};

export const nativeBiometrics: BiometricAuthenticator = {
  label: 'Face ID or fingerprint',
  async isAvailable() {
    return (
      (await LocalAuthentication.hasHardwareAsync()) &&
      (await LocalAuthentication.isEnrolledAsync())
    );
  },
  async enrol() {
    // The OS owns enrolment; confirm the person can pass a check before turning it on.
    const r = await LocalAuthentication.authenticateAsync({
      promptMessage: 'Turn on biometric unlock',
      disableDeviceFallback: true,
    });
    return r.success;
  },
  async authenticate(reason) {
    const r = await LocalAuthentication.authenticateAsync({
      promptMessage: reason,
      cancelLabel: 'Use passcode',
      // Biometrics only: the passcode fallback is our own, with its own lockout.
      disableDeviceFallback: true,
    });
    return r.success;
  },
};

export async function createWalletApi(): Promise<WalletApi> {
  if (process.env.EXPO_PUBLIC_BACKEND !== 'firebase') return new DemoWalletApi();

  const [{ initializeApp }, authMod, { default: AsyncStorage }, { FirebaseWalletApi }] =
    await Promise.all([
      import('firebase/app'),
      import('firebase/auth'),
      import('@react-native-async-storage/async-storage'),
      import('@crystal/client/firebase'),
    ]);
  const app = initializeApp({
    apiKey: process.env.EXPO_PUBLIC_FIREBASE_API_KEY,
    authDomain: process.env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN,
    projectId: process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID,
    storageBucket: process.env.EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET,
    messagingSenderId: process.env.EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
    appId: process.env.EXPO_PUBLIC_FIREBASE_APP_ID,
  });
  // getReactNativePersistence is only exported from the React Native build of firebase/auth.
  const { getReactNativePersistence } = authMod as unknown as {
    getReactNativePersistence: (s: typeof AsyncStorage) => import('firebase/auth').Persistence;
  };
  const auth = authMod.initializeAuth(app, {
    persistence: getReactNativePersistence(AsyncStorage),
  });
  return new FirebaseWalletApi(app, {
    auth,
    useEmulators: process.env.EXPO_PUBLIC_USE_EMULATORS === 'true',
    readUpload: async ({ data }) => (await fetch(data as string)).blob(),
  });
}
