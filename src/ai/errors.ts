export type AiFailureKind =
  | 'CONFIG_MISSING'
  | 'APP_CHECK_FAILED'
  | 'NETWORK_UNAVAILABLE'
  | 'API_NOT_ENABLED'
  | 'QUOTA_OR_RATE_LIMIT'
  | 'INVALID_RESPONSE'
  | 'SOURCE_MISMATCH'
  | 'INPUT_REJECTED'
  | 'ON_DEVICE_UNAVAILABLE'
  | 'ON_DEVICE_NEEDS_USER_ACTIVATION'
  | 'ON_DEVICE_FAILED'
  | 'UNKNOWN';

export class AiIntegrationError extends Error {
  constructor(
    public readonly kind: AiFailureKind,
    message: string,
    public readonly recovery: string
  ) {
    super(message);
    this.name = 'AiIntegrationError';
  }
}

/** Maps an arbitrary thrown value from the Firebase SDK / fetch layer into a typed error. */
export function classifyFirebaseError(err: unknown): AiIntegrationError {
  if (err instanceof AiIntegrationError) return err;
  const code = String((err as { code?: unknown })?.code ?? '');
  const msg = err instanceof Error ? err.message : String(err);
  const hay = `${code} ${msg}`.toLowerCase();

  if (hay.includes('appcheck') || hay.includes('app-check') || hay.includes('app check')) {
    return new AiIntegrationError(
      'APP_CHECK_FAILED',
      `App Check rejected the request: ${msg}`,
      'Register the localhost debug token in Firebase Console > App Check > Apps > Manage debug tokens, then reload.'
    );
  }
  if (
    hay.includes('api-not-enabled') ||
    hay.includes('api_not_enabled') ||
    hay.includes('has not been used')
  ) {
    return new AiIntegrationError(
      'API_NOT_ENABLED',
      `Firebase AI Logic API is not enabled: ${msg}`,
      'Enable Firebase AI Logic (Gemini Developer API, no-billing tier) in the Firebase Console.'
    );
  }
  if (
    hay.includes('429') ||
    hay.includes('quota') ||
    hay.includes('resource_exhausted') ||
    hay.includes('rate limit')
  ) {
    return new AiIntegrationError(
      'QUOTA_OR_RATE_LIMIT',
      `Quota or rate limit reached: ${msg}`,
      'Wait and retry. Do not enable billing; stay on the free tier.'
    );
  }
  if (
    hay.includes('fetch-error') ||
    hay.includes('failed to fetch') ||
    hay.includes('network') ||
    hay.includes('offline')
  ) {
    return new AiIntegrationError(
      'NETWORK_UNAVAILABLE',
      `Network unavailable: ${msg}`,
      'Check connectivity and press Retry.'
    );
  }
  return new AiIntegrationError('UNKNOWN', msg, 'Press Retry; if it persists, check the browser console.');
}
