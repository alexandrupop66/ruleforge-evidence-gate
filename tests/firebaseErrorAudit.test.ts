import { describe, expect, it } from 'vitest';
import {
  AiIntegrationError, classifyFirebaseError, safeFirebaseFailureEvidence
} from '../src/ai/errors';

function sdkError(message: string, status?: number): Error {
  return Object.assign(new Error(message), {
    code: 'AI/fetch-error',
    ...(status === undefined ? {} : { status })
  });
}

describe('Firebase HTTP error classification and safe experiment evidence', () => {
  it('classifies a Firebase FETCH_ERROR with HTTP 500 as a server error, not an outage', () => {
    const e = classifyFirebaseError(sdkError('Firebase: Error fetching from endpoint: [500 Internal Server Error]'));
    expect(e.kind).toBe('SERVICE_ERROR');
    expect(e.diagnostics).toEqual({ httpStatus: 500, sdkCode: 'AI/fetch-error' });
    expect(e.recovery).not.toMatch(/press retry/i);
  });

  it('classifies HTTP 503 from an explicit numeric property', () => {
    const e = classifyFirebaseError(sdkError('An SDK fetch-error occurred', 503));
    expect(e.kind).toBe('SERVICE_ERROR');
    expect(e.diagnostics.httpStatus).toBe(503);
  });

  it('classifies HTTP 502 and 504 from informative status phrases', () => {
    expect(classifyFirebaseError(sdkError('HTTP 502 Bad Gateway')).diagnostics.httpStatus).toBe(502);
    expect(classifyFirebaseError(sdkError('status: 504')).diagnostics.httpStatus).toBe(504);
  });

  it('records HTTP 403 without claiming it was necessarily App Check', () => {
    const e = classifyFirebaseError(Object.assign(new Error('Forbidden'), { code: 'AI/fetch-error', status: 403 }));
    expect(e.kind).toBe('HTTP_ERROR');
    expect(e.diagnostics.httpStatus).toBe(403);
  });

  it('maps an explicitly App Check-related failure to App Check', () => {
    const e = classifyFirebaseError(Object.assign(new Error('App Check rejected the token'), { code: 'AI/fetch-error', status: 403 }));
    expect(e.kind).toBe('APP_CHECK_FAILED');
  });

  it('maps HTTP 429 to rate limit, including a status in the SDK message', () => {
    expect(classifyFirebaseError(sdkError('HTTP 429 Too Many Requests')).kind).toBe('QUOTA_OR_RATE_LIMIT');
    expect(classifyFirebaseError(sdkError('quota', 429)).diagnostics.httpStatus).toBe(429);
  });

  it('does not misclassify an SDK FETCH_ERROR of unknown HTTP status as network failure', () => {
    const e = classifyFirebaseError(sdkError('Error fetching from Firebase AI Logic endpoint'));
    expect(e.kind).toBe('REQUEST_FAILED');
    expect(e.diagnostics.httpStatus).toBeUndefined();
  });

  it('classifies an actual browser transport failure as network unavailable', () => {
    const e = classifyFirebaseError(sdkError('Failed to fetch'));
    expect(e.kind).toBe('NETWORK_UNAVAILABLE');
    expect(e.diagnostics.httpStatus).toBeUndefined();
  });

  it('extracts a bounded status from the SDK customErrorData when present', () => {
    const e = classifyFirebaseError(Object.assign(new Error('fetch-error'), {
      code: 'AI/fetch-error',
      customErrorData: { httpStatus: '500' }
    }));
    expect(e.diagnostics.httpStatus).toBe(500);
    expect(e.kind).toBe('SERVICE_ERROR');
  });

  it('does not mistake a number in unrelated text for an HTTP status', () => {
    const e = classifyFirebaseError(sdkError('Project identifier 500 had a fetch-error'));
    expect(e.kind).toBe('REQUEST_FAILED');
    expect(e.diagnostics.httpStatus).toBeUndefined();
  });

  it('exports only allowlisted fields, never a raw error message, secret, URL or prompt', () => {
    const raw = sdkError('HTTP 500 at https://private.example/?token=SECRET_KEY and prompt=PRIVATE_TICKET');
    const record = safeFirebaseFailureEvidence(classifyFirebaseError(raw));
    expect(record).toEqual({ errorKind: 'SERVICE_ERROR', httpStatus: 500, sdkCode: 'AI/fetch-error' });
    const json = JSON.stringify(record);
    for (const forbidden of ['SECRET_KEY', 'PRIVATE_TICKET', 'https://', 'prompt', 'token']) {
      expect(json).not.toContain(forbidden);
    }
  });

  it('drops untrusted SDK codes containing credentials and keeps unknown status honest', () => {
    const raw = Object.assign(new Error('Error fetching from server'), { code: 'AI/fetch-error?token=SECRET_KEY' });
    const record = safeFirebaseFailureEvidence(classifyFirebaseError(raw));
    expect(record).toEqual({ errorKind: 'UNKNOWN' });
    expect(JSON.stringify(record)).not.toContain('SECRET_KEY');
  });

  it('preserves typed existing errors and supports legacy constructor callers', () => {
    const original = new AiIntegrationError('INPUT_REJECTED', 'Bad input', 'Stop');
    expect(classifyFirebaseError(original)).toBe(original);
    expect(safeFirebaseFailureEvidence(original)).toEqual({ errorKind: 'INPUT_REJECTED' });
  });
});
