import { describe, expect, it } from 'vitest';
import { InferenceSource } from 'firebase/ai';
import { CloudRuleProposer, buildProposalPrompt, type GenerativeModelLike } from '../src/ai/cloudProposer';
import { readConfig, DEFAULT_CLOUD_MODEL } from '../src/ai/config';
import { AiIntegrationError, classifyFirebaseError } from '../src/ai/errors';
import { mapInferenceSource, verifyInferenceSource } from '../src/ai/inferenceSource';
import { OnDeviceClassifier, type BrowserEnv, type OnDeviceModelLike } from '../src/ai/onDeviceClassifier';
import { validateProposalJson } from '../src/ai/proposalSchema';
import { runNanoDiagnostic } from '../src/ai/diagnostic';
import { assertOnDeviceBatch, selectCandidateOnValidation } from '../src/ai/selection';
import { LexicalBaselineClassifier } from '../src/core/baselineClassifier';
import {
  DatasetIntegrityError,
  getDiagnosticTickets,
  getHoldoutTickets,
  getValidationTickets
} from '../src/core/dataset';
import type { ClassificationPrediction, RuleSet, TicketClassifier } from '../src/core/types';

const RULE: RuleSet = {
  id: 'rule-v0',
  version: '0.1.0',
  systemInstruction: 'Classify the ticket into one of four categories.',
  createdAtIso: '2026-11-14T00:00:00.000Z'
};
const GOOD_JSON = JSON.stringify({
  candidates: [
    { systemInstruction: 'Prefer BILLING_DISPUTE when money or invoices are mentioned.', rationale: 'Fixes billing misses.' }
  ]
});
/** Registered error list from a (fake, injected) ON_DEVICE diagnostic run with `n` wrong predictions. */
async function nanoErrors(n = 3) {
  const tickets = getDiagnosticTickets();
  const wrongIds = new Set(tickets.slice(0, n).map((t) => t.text));
  const byText = new Map(tickets.map((t) => [t.text, t.expectedCategory]));
  const exec: TicketClassifier = {
    classify: async (text) => ({
      rawOutput: wrongIds.has(text) ? 'TECHNICAL_OUTAGE' : byText.get(text)!,
      latencyMs: 1,
      source: 'ON_DEVICE'
    })
  };
  const run = await runNanoDiagnostic(tickets, exec, RULE);
  return run.errors;
}

function fakeCloud(text: string, ...rest: [source?: unknown]): GenerativeModelLike {
  // rest.length === 0 -> default in_cloud; an explicit undefined means "SDK reported no source".
  const source = rest.length === 0 ? InferenceSource.IN_CLOUD : rest[0];
  return { generateContent: async () => ({ response: { text: () => text, inferenceSource: source } }) };
}

describe('Config', () => {
  it('reports every missing required variable and never returns partial config', () => {
    try {
      readConfig({ VITE_FIREBASE_API_KEY: 'x' });
      expect.unreachable();
    } catch (e) {
      expect((e as AiIntegrationError).kind).toBe('CONFIG_MISSING');
      expect((e as Error).message).toContain('VITE_FIREBASE_PROJECT_ID');
    }
  });
  it('applies the default model and accepts an override', () => {
    const env = {
      VITE_FIREBASE_API_KEY: 'k',
      VITE_FIREBASE_AUTH_DOMAIN: 'd',
      VITE_FIREBASE_PROJECT_ID: 'p',
      VITE_FIREBASE_APP_ID: 'a',
      VITE_FIREBASE_APPCHECK_SITE_KEY: 's'
    };
    expect(readConfig(env).cloudModel).toBe(DEFAULT_CLOUD_MODEL);
    expect(readConfig({ ...env, VITE_CLOUD_MODEL: 'other' }).cloudModel).toBe('other');
  });
});

describe('Cloud response validation', () => {
  it('accepts a well-formed proposal', () => {
    expect(validateProposalJson(GOOD_JSON)).toHaveLength(1);
  });
  it.each([
    ['empty', ''],
    ['non-JSON', 'here are some ideas'],
    ['truncated JSON', '{"candidates":[{"systemInstruction":'],
    ['array top level', '[]'],
    ['extra top-level field', '{"candidates":[],"x":1}'],
    ['zero candidates', '{"candidates":[]}'],
    ['too many candidates', JSON.stringify({ candidates: Array(4).fill({ systemInstruction: 'x'.repeat(30), rationale: 'r' }) })],
    ['extra candidate field', JSON.stringify({ candidates: [{ systemInstruction: 'x'.repeat(30), rationale: 'r', score: 1 }] })],
    ['missing rationale', JSON.stringify({ candidates: [{ systemInstruction: 'x'.repeat(30) }] })],
    ['non-string field', JSON.stringify({ candidates: [{ systemInstruction: 5, rationale: 'r' }] })],
    ['instruction too short', JSON.stringify({ candidates: [{ systemInstruction: 'short', rationale: 'r' }] })],
    ['instruction too long', JSON.stringify({ candidates: [{ systemInstruction: 'x'.repeat(1300), rationale: 'r' }] })]
  ])('rejects %s', (_n, raw) => {
    expect(() => validateProposalJson(raw)).toThrowError(AiIntegrationError);
  });
  it('proposer surfaces malformed JSON as INVALID_RESPONSE and returns nothing', async () => {
    const p = new CloudRuleProposer(fakeCloud('not json'), 'm');
    await expect(p.proposeCandidates(RULE, await nanoErrors())).rejects.toMatchObject({ kind: 'INVALID_RESPONSE' });
  });
  it('returns candidates with provenance (model, parent, diagnostic ids, IN_CLOUD)', async () => {
    const p = new CloudRuleProposer(fakeCloud(GOOD_JSON), 'gemini-test', () => new Date('2026-11-15T00:00:00Z'));
    const [c] = await p.proposeCandidates(RULE, await nanoErrors());
    expect(c.provenance).toMatchObject({ source: 'IN_CLOUD', model: 'gemini-test', parentRuleId: 'rule-v0' });
    expect(c.provenance.diagnosticTicketIds).toHaveLength(3);
    expect(c.id).toBe('rule-v0-cloud-1');
  });
});

describe('Inference source verification (real SDK values)', () => {
  it('SDK constants are in_cloud / on_device', () => {
    expect(InferenceSource.IN_CLOUD).toBe('in_cloud');
    expect(InferenceSource.ON_DEVICE).toBe('on_device');
    expect(mapInferenceSource('in_cloud')).toBe('IN_CLOUD');
    expect(mapInferenceSource('on_device')).toBe('ON_DEVICE');
    expect(mapInferenceSource('IN_CLOUD')).toBeNull();
    expect(mapInferenceSource(undefined)).toBeNull();
  });
  it('rejects mismatched or missing source', () => {
    expect(() => verifyInferenceSource('on_device', 'IN_CLOUD')).toThrowError(/SOURCE_MISMATCH|Expected/);
    expect(() => verifyInferenceSource(undefined, 'IN_CLOUD')).toThrowError(AiIntegrationError);
  });
  it('proposer discards a response whose source is on_device or missing', async () => {
    for (const src of ['on_device', undefined, 'weird']) {
      const p = new CloudRuleProposer(fakeCloud(GOOD_JSON, src), 'm');
      await expect(p.proposeCandidates(RULE, await nanoErrors())).rejects.toMatchObject({ kind: 'SOURCE_MISMATCH' });
    }
  });
});

describe('Firebase / App Check / connectivity errors', () => {
  const failing = (e: unknown): GenerativeModelLike => ({
    generateContent: async () => {
      throw e;
    }
  });
  it.each([
    [Object.assign(new Error('AppCheck token invalid (appCheck/fetch-status-error)'), { code: 'error' }), 'APP_CHECK_FAILED'],
    [Object.assign(new Error('Failed to fetch'), { code: 'AI/fetch-error' }), 'NETWORK_UNAVAILABLE'],
    [new Error('429 RESOURCE_EXHAUSTED quota'), 'QUOTA_OR_RATE_LIMIT'],
    [Object.assign(new Error('API has not been used in project'), { code: 'AI/api-not-enabled' }), 'API_NOT_ENABLED'],
    [new Error('boom'), 'UNKNOWN']
  ])('maps %# to %s through the proposer', async (err, kind) => {
    const p = new CloudRuleProposer(failing(err), 'm');
    await expect(p.proposeCandidates(RULE, await nanoErrors())).rejects.toMatchObject({ kind });
  });
  it('classifyFirebaseError passes typed errors through', () => {
    const e = new AiIntegrationError('CONFIG_MISSING', 'm', 'r');
    expect(classifyFirebaseError(e)).toBe(e);
  });
});

describe('Holdout isolation', () => {
  it('diagnostic run rejects holdout and validation tickets; proposer rejects hand-built lists', async () => {
    const exec: TicketClassifier = { classify: async () => ({ rawOutput: 'BILLING_DISPUTE', latencyMs: 1, source: 'ON_DEVICE' }) };
    await expect(runNanoDiagnostic(getHoldoutTickets() as never, exec, RULE)).rejects.toThrowError(DatasetIntegrityError);
    await expect(runNanoDiagnostic(getValidationTickets() as never, exec, RULE)).rejects.toThrowError(DatasetIntegrityError);
    const p = new CloudRuleProposer(fakeCloud(GOOD_JSON), 'm');
    const hold = getHoldoutTickets()[0] as never;
    await expect(p.proposeCandidates(RULE, [{ ticket: hold, predicted: 'BILLING_DISPUTE' }])).rejects.toMatchObject({ kind: 'INPUT_REJECTED' });
  });
  it('prompt contains only the supplied diagnostic examples and no holdout text', async () => {
    const prompt = buildProposalPrompt(RULE, await nanoErrors());
    for (const h of getHoldoutTickets()) expect(prompt).not.toContain(h.text);
    for (const v of getValidationTickets()) expect(prompt).not.toContain(v.text);
    for (const e of await nanoErrors()) expect(prompt).toContain(e.ticket.id);
  });
  it('candidate selection rejects holdout and diagnostic tickets', async () => {
    const exec: TicketClassifier = new LexicalBaselineClassifier();
    await expect(selectCandidateOnValidation(RULE, [RULE], getHoldoutTickets() as never, exec)).rejects.toThrowError(DatasetIntegrityError);
    await expect(selectCandidateOnValidation(RULE, [RULE], getDiagnosticTickets() as never, exec)).rejects.toThrowError(DatasetIntegrityError);
  });
  it('selection reads only validation tickets from a real-source executor', async () => {
    const seen: string[] = [];
    const exec: TicketClassifier = {
      classify: async (text) => {
        seen.push(text);
        return { rawOutput: 'BILLING_DISPUTE', latencyMs: 1, source: 'ON_DEVICE' };
      }
    };
    const res = await selectCandidateOnValidation(RULE, [{ ...RULE, id: 'c1' }], getValidationTickets(), exec);
    expect(res.outcomes).toHaveLength(1);
    const valTexts = new Set(getValidationTickets().map((t) => t.text));
    expect(seen.every((t) => valTexts.has(t))).toBe(true);
    for (const h of getHoldoutTickets()) expect(seen).not.toContain(h.text);
  });
  it('refuses to gate on simulated (LOCAL_DETERMINISTIC) predictions', async () => {
    await expect(
      selectCandidateOnValidation(RULE, [RULE], getValidationTickets(), new LexicalBaselineClassifier())
    ).rejects.toMatchObject({ kind: 'SOURCE_MISMATCH' });
    const sim: ClassificationPrediction = { ticketId: 'VAL-01', rawOutput: 'A', latencyMs: 0, source: 'LOCAL_DETERMINISTIC' };
    expect(() => assertOnDeviceBatch([{ id: 'VAL-01' }], [sim])).toThrowError(AiIntegrationError);
  });
});

describe('On-device executor: unavailability and no cloud fallback', () => {
  const okEnv: BrowserEnv = { hasLanguageModelApi: () => true, userActivationActive: () => true };
  const model = (over: Partial<OnDeviceModelLike> = {}): OnDeviceModelLike => ({
    initializeDeviceModel: async () => undefined,
    generateContent: async () => ({ response: { text: () => 'BILLING_DISPUTE', inferenceSource: 'on_device' } }),
    ...over
  });

  it('is UNAVAILABLE when the Prompt API is missing', async () => {
    const c = new OnDeviceClassifier(model(), { hasLanguageModelApi: () => false, userActivationActive: () => true });
    await expect(c.prepare()).rejects.toMatchObject({ kind: 'ON_DEVICE_UNAVAILABLE' });
    expect(c.getState()).toBe('UNAVAILABLE');
  });
  it('requires user activation', async () => {
    const c = new OnDeviceClassifier(model(), { hasLanguageModelApi: () => true, userActivationActive: () => false });
    await expect(c.prepare()).rejects.toMatchObject({ kind: 'ON_DEVICE_NEEDS_USER_ACTIVATION' });
  });
  it('maps init (download/hardware) failure to UNAVAILABLE', async () => {
    const c = new OnDeviceClassifier(
      model({ initializeDeviceModel: async () => { throw new Error('download failed'); } }),
      okEnv
    );
    await expect(c.prepare()).rejects.toMatchObject({ kind: 'ON_DEVICE_UNAVAILABLE' });
    expect(c.getState()).toBe('UNAVAILABLE');
  });
  it('refuses to classify before prepare()', async () => {
    const c = new OnDeviceClassifier(model(), okEnv);
    await expect(c.classify('t', RULE)).rejects.toMatchObject({ kind: 'ON_DEVICE_UNAVAILABLE' });
  });
  it('inference failure surfaces as ON_DEVICE_FAILED, never a cloud result', async () => {
    let cloudCalled = false;
    const c = new OnDeviceClassifier(
      model({ generateContent: async () => { throw new Error('session crashed'); } }),
      okEnv
    );
    await c.prepare();
    await expect(c.classify('t', RULE)).rejects.toMatchObject({ kind: 'ON_DEVICE_FAILED' });
    expect(cloudCalled).toBe(false);
  });
  it('rejects a response that claims in_cloud (forbidden silent fallback)', async () => {
    const c = new OnDeviceClassifier(
      model({ generateContent: async () => ({ response: { text: () => 'BILLING_DISPUTE', inferenceSource: 'in_cloud' } }) }),
      okEnv
    );
    await c.prepare();
    await expect(c.classify('t', RULE)).rejects.toMatchObject({ kind: 'SOURCE_MISMATCH' });
  });
  it('returns ON_DEVICE source on a verified response', async () => {
    const c = new OnDeviceClassifier(model(), okEnv);
    await c.prepare();
    const r = await c.classify('t', RULE);
    expect(r).toMatchObject({ rawOutput: 'BILLING_DISPUTE', source: 'ON_DEVICE' });
  });
});
