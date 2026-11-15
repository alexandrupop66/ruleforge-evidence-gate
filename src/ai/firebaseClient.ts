import { initializeApp, type FirebaseApp } from 'firebase/app';
import { initializeAppCheck, ReCaptchaEnterpriseProvider } from 'firebase/app-check';
import { getAI, getGenerativeModel, GoogleAIBackend, InferenceMode } from 'firebase/ai';
import type { AppConfig } from './config';
import type { GenerativeModelLike } from './cloudProposer';
import type { OnDeviceModelLike } from './onDeviceClassifier';
import { PROPOSAL_RESPONSE_SCHEMA } from './proposalSchema';

export interface FirebaseServices {
  readonly app: FirebaseApp;
  createCloudProposerModel(): GenerativeModelLike;
  createOnDeviceModel(): OnDeviceModelLike;
}

/**
 * Initialises Firebase + App Check + AI Logic (Gemini Developer API backend).
 * App Check debug workflow (localhost only): FIREBASE_APPCHECK_DEBUG_TOKEN = true makes the SDK print
 * a debug token in the browser console; register it in Firebase Console > App Check. The token is never
 * committed. A pre-registered token may be supplied via VITE_APPCHECK_DEBUG_TOKEN in .env.local.
 */
export function initFirebase(config: AppConfig, debugToken?: string): FirebaseServices {
  const isLocalhost =
    typeof location !== 'undefined' && (location.hostname === 'localhost' || location.hostname === '127.0.0.1');
  if (isLocalhost) {
    (self as unknown as { FIREBASE_APPCHECK_DEBUG_TOKEN?: boolean | string }).FIREBASE_APPCHECK_DEBUG_TOKEN =
      debugToken && debugToken.trim() !== '' ? debugToken.trim() : true;
  }

  const app = initializeApp({ ...config.firebase });
  initializeAppCheck(app, {
    provider: new ReCaptchaEnterpriseProvider(config.appCheckSiteKey),
    isTokenAutoRefreshEnabled: true
  });
  const ai = getAI(app, { backend: new GoogleAIBackend() });

  return {
    app,
    createCloudProposerModel: () =>
      getGenerativeModel(ai, {
        mode: InferenceMode.ONLY_IN_CLOUD,
        inCloudParams: {
          model: config.cloudModel,
          generationConfig: {
            responseMimeType: 'application/json',
            responseSchema: PROPOSAL_RESPONSE_SCHEMA
          }
        }
      }),
    createOnDeviceModel: () => getGenerativeModel(ai, { mode: InferenceMode.ONLY_ON_DEVICE })
  };
}
