import { AiIntegrationError } from './errors';

export interface FirebaseWebConfig {
  readonly apiKey: string;
  readonly authDomain: string;
  readonly projectId: string;
  readonly appId: string;
  readonly messagingSenderId: string;
  readonly storageBucket: string;
}

export interface AppConfig {
  readonly firebase: FirebaseWebConfig;
  /** reCAPTCHA Enterprise site key (public). Optional on localhost where the debug token is used. */
  readonly appCheckSiteKey: string;
  readonly cloudModel: string;
}

/** Model name requested by the Stage 2 brief. Overridable via VITE_CLOUD_MODEL. */
export const DEFAULT_CLOUD_MODEL = 'gemini-3.8-flash';

const REQUIRED = [
  'VITE_FIREBASE_API_KEY',
  'VITE_FIREBASE_AUTH_DOMAIN',
  'VITE_FIREBASE_PROJECT_ID',
  'VITE_FIREBASE_APP_ID',
  'VITE_FIREBASE_APPCHECK_SITE_KEY'
] as const;

/** Pure: takes an env record (import.meta.env in the browser, a literal in tests). */
export function readConfig(env: Record<string, string | undefined>): AppConfig {
  const missing = REQUIRED.filter((k) => !env[k] || env[k]!.trim() === '');
  if (missing.length > 0) {
    throw new AiIntegrationError(
      'CONFIG_MISSING',
      `Missing configuration: ${missing.join(', ')}`,
      'Copy .env.example to .env.local and fill in the Firebase web app values (never commit .env.local).'
    );
  }
  const v = (k: string): string => (env[k] ?? '').trim();
  return Object.freeze({
    firebase: Object.freeze({
      apiKey: v('VITE_FIREBASE_API_KEY'),
      authDomain: v('VITE_FIREBASE_AUTH_DOMAIN'),
      projectId: v('VITE_FIREBASE_PROJECT_ID'),
      appId: v('VITE_FIREBASE_APP_ID'),
      messagingSenderId: v('VITE_FIREBASE_MESSAGING_SENDER_ID'),
      storageBucket: v('VITE_FIREBASE_STORAGE_BUCKET')
    }),
    appCheckSiteKey: v('VITE_FIREBASE_APPCHECK_SITE_KEY'),
    cloudModel: v('VITE_CLOUD_MODEL') || DEFAULT_CLOUD_MODEL
  });
}
