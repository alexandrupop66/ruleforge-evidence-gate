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
  | 'SERVICE_ERROR'
  | 'HTTP_ERROR'
  | 'REQUEST_FAILED'
  | 'UNKNOWN';

/** Metadata safe to retain in evidence: never include raw SDK messages, URLs or headers. */
export interface SafeFirebaseErrorDetails {
  readonly httpStatus?: number;
  readonly sdkCode?: string;
}

export class AiIntegrationError extends Error {
  constructor(
    public readonly kind: AiFailureKind,
    message: string,
    public readonly recovery: string,
    public readonly diagnostics: SafeFirebaseErrorDetails = {}
  ) {
    super(message);
    this.name = 'AiIntegrationError';
  }
}

function parseHttpStatus(value: unknown): number | undefined {
  const numeric = typeof value === 'number'
    ? value
    : typeof value === 'string' && /^[45]\d{2}$/.test(value.trim())
      ? Number(value.trim())
      : NaN;
  return Number.isInteger(numeric) && numeric >= 400 && numeric <= 599 ? numeric : undefined;
}

function getSafeDetails(err: unknown, message: string): SafeFirebaseErrorDetails {
  const obj = typeof err === 'object' && err !== null ? err as Record<string, unknown> : {};
  const extra = typeof obj.customErrorData === 'object' && obj.customErrorData !== null
    ? obj.customErrorData as Record<string, unknown>
    : {};
  const direct = [
    obj.httpStatus, obj.statusCode, obj.status,
    extra.httpStatus, extra.statusCode, extra.status
  ].map(parseHttpStatus).find((status) => status !== undefined);

  // Firebase often embeds the HTTP status in a FETCH_ERROR message; do not
  // confuse SDK code "fetch-error" with actual browser network unavailability.
  const indicated = message.match(
    /(?:\bHTTP(?:\s+status)?\s*[:=]?\s*|\bstatus(?:\s+code)?\s*[:=]?\s*|\[\s*)([45]\d{2})(?=[\s\]\):,;.]|$)/i
  ) ?? message.match(
    /\b([45]\d{2})\s+(?:Internal Server Error|Bad Gateway|Service Unavailable|Gateway Timeout|Forbidden|Too Many Requests|Not Found)\b/i
  );
  const httpStatus = direct ?? (indicated ? parseHttpStatus(indicated[1]) : undefined);

  const rawCode = typeof obj.code === 'string' ? obj.code : '';
  const sdkCode = /^(?:[a-z][a-z0-9-]{0,22}\/)?[a-z][a-z0-9-]{0,48}$/i.test(rawCode)
    ? rawCode
    : undefined;
  return {
    ...(httpStatus !== undefined ? { httpStatus } : {}),
    ...(sdkCode !== undefined ? { sdkCode } : {})
  };
}

/** Whitelist for the JSON failure export. Never persist raw errors or model prompts. */
export function safeFirebaseFailureEvidence(error: AiIntegrationError): {
  errorKind: AiFailureKind;
  httpStatus?: number;
  sdkCode?: string;
} {
  return {
    errorKind: error.kind,
    ...(error.diagnostics.httpStatus !== undefined ? { httpStatus: error.diagnostics.httpStatus } : {}),
    ...(error.diagnostics.sdkCode !== undefined ? { sdkCode: error.diagnostics.sdkCode } : {})
  };
}

/** Classify the real HTTP status before the SDK's generic FETCH_ERROR code. */
export function classifyFirebaseError(err: unknown): AiIntegrationError {
  if (err instanceof AiIntegrationError) return err;
  const msg = err instanceof Error ? err.message : String(err);
  const details = getSafeDetails(err, msg);
  const hay = ((details.sdkCode ?? '') + ' ' + msg).toLowerCase();
  const status = details.httpStatus;

  if (status !== undefined && status >= 500) {
    return new AiIntegrationError(
      'SERVICE_ERROR',
      'Firebase AI Logic server returned HTTP ' + status + '.',
      'Preserve the failure and inspect service logs; no automatic retry in the frozen experiment.',
      details
    );
  }
  if (hay.includes('appcheck') || hay.includes('app-check') || hay.includes('app check')) {
    return new AiIntegrationError(
      'APP_CHECK_FAILED',
      'Firebase App Check request was rejected.',
      'Inspect App Check configuration without exposing debug tokens.',
      details
    );
  }
  if (hay.includes('api-not-enabled') || hay.includes('api_not_enabled') || hay.includes('has not been used')) {
    return new AiIntegrationError(
      'API_NOT_ENABLED',
      'Firebase AI Logic API is not enabled.',
      'Verify API activation without enabling billing.',
      details
    );
  }
  if (status === 429 || (status === undefined && (
    hay.includes('429') || hay.includes('quota') ||
    hay.includes('resource_exhausted') || hay.includes('rate limit')
  ))) {
    return new AiIntegrationError(
      'QUOTA_OR_RATE_LIMIT',
      'Firebase AI Logic quota or rate limit was reached.',
      'Record the attempt; do not enable billing or retry automatically.',
      details
    );
  }
  if (status !== undefined) {
    return new AiIntegrationError(
      'HTTP_ERROR',
      'Firebase AI Logic request returned HTTP ' + status + '.',
      'Inspect the failed request and preserve its evidence.',
      details
    );
  }
  if (hay.includes('failed to fetch') || hay.includes('network') || hay.includes('offline')) {
    return new AiIntegrationError(
      'NETWORK_UNAVAILABLE',
      'The request failed before a confirmed HTTP response.',
      'Inspect connectivity; the frozen experiment must not retry automatically.',
      details
    );
  }
  if (hay.includes('fetch-error')) {
    return new AiIntegrationError(
      'REQUEST_FAILED',
      'Firebase AI Logic reported FETCH_ERROR without a confirmed HTTP status.',
      'Inspect the original browser response or service logs; do not assume an internet outage.',
      details
    );
  }
  return new AiIntegrationError(
    'UNKNOWN',
    'An unclassified Firebase AI Logic error occurred.',
    'Preserve the failure and inspect the browser console without exposing secrets.',
    details
  );
}
