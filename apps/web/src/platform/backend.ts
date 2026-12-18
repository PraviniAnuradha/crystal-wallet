import { DemoWalletApi, type WalletApi } from '@crystal/client';

/**
 * Chooses the back end from environment variables.
 * Demo mode needs no set-up; Firebase mode is loaded lazily so the demo bundle
 * stays small.
 */
export async function createWalletApi(): Promise<WalletApi> {
  if (import.meta.env.VITE_BACKEND !== 'firebase') return new DemoWalletApi();

  const [
    { initializeApp },
    { initializeAppCheck, ReCaptchaEnterpriseProvider },
    { FirebaseWalletApi },
  ] = await Promise.all([
    import('firebase/app'),
    import('firebase/app-check'),
    import('@crystal/client/firebase'),
  ]);
  const env = import.meta.env;
  const app = initializeApp({
    apiKey: env.VITE_FIREBASE_API_KEY,
    authDomain: env.VITE_FIREBASE_AUTH_DOMAIN,
    projectId: env.VITE_FIREBASE_PROJECT_ID,
    storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET,
    messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID,
    appId: env.VITE_FIREBASE_APP_ID,
  });
  if (env.VITE_APPCHECK_SITE_KEY) {
    initializeAppCheck(app, {
      provider: new ReCaptchaEnterpriseProvider(env.VITE_APPCHECK_SITE_KEY),
      isTokenAutoRefreshEnabled: true,
    });
  }
  return new FirebaseWalletApi(app, { useEmulators: env.VITE_USE_EMULATORS === 'true' });
}
