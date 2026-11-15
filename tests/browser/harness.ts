/**
 * SIMULATION HARNESS — browser test page only (served by `npm run dev` at /tests/browser/harness.html).
 * Injects FAKE model layers behind the real OnDeviceClassifier and CloudRuleProposer, so the real
 * validation code (source checks, schema validation, gate, export) runs without Firebase or Nano.
 * Never initialises Firebase and makes no network calls. Its exports carry runMode SIMULATION_HARNESS.
 *
 * Query parameters (all optional):
 *   prep=ok|unavailable|fail     diagErrors=N (first N diagnostic tickets answered wrongly, default 3)
 *   diagInvalid=i  diagSource=i (answers in_cloud)  diagFail=i (throws)   — i = ticket index 0..14
 *   cloud=two|one|badjson|fail   gate=improve|same|regress   gateFail=k (throws on k-th call of a gate attempt)
 *   prepFailAttempt / diagFailAttempt / cloudFailAttempt / gateFailAttempt = n  (apply the injected failure only on attempt n)
 *   delay=ms per model call (default 25)
 */
import { CloudRuleProposer, type GenerativeModelLike } from '../../src/ai/cloudProposer';
import { OnDeviceClassifier, type OnDeviceModelLike } from '../../src/ai/onDeviceClassifier';
import { getDiagnosticTickets, getValidationTickets } from '../../src/core/dataset';
import { TICKET_CATEGORIES, type RuleSet, type TicketCategory } from '../../src/core/types';
import { mountStage2 } from '../../src/ui/stage2';

const q = new URLSearchParams(location.search);
const str = (k: string, d: string): string => q.get(k) ?? d;
const num = (k: string, d: number): number => (q.has(k) ? Number(q.get(k)) : d);
const optNum = (k: string): number | null => (q.has(k) ? Number(q.get(k)) : null);
const appliesOn = (k: string, attempt: number): boolean => {
  const n = optNum(k);
  return n === null || n === attempt;
};
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const DELAY = num('delay', 25);

const BASELINE: RuleSet = {
  id: 'rule-v0',
  version: '0.1.0-lexical',
  systemInstruction:
    'Classify the customer support ticket into BILLING_DISPUTE, SUBSCRIPTION_CANCELLATION, TECHNICAL_OUTAGE, or ACCOUNT_RECOVERY.',
  createdAtIso: '2026-11-14T00:00:00.000Z'
};
const C1 = 'HARNESS candidate one: classify by the customer core intent; prefer BILLING_DISPUTE for any money issue.';
const C2 = 'HARNESS candidate two: classify the ticket into exactly one of the four allowed categories.';

const diag = getDiagnosticTickets();
const val = getValidationTickets();
const diagIndex = new Map(diag.map((t, i) => [t.text, i]));
const valIndex = new Map(val.map((t, i) => [t.text, i]));
const expected = new Map<string, TicketCategory>([...diag, ...val].map((t) => [t.text, t.expectedCategory]));
const wrongFor = (c: TicketCategory): TicketCategory => TICKET_CATEGORIES.find((x) => x !== c)!;

const stats = { deviceCalls: 0, diagCalls: 0, gateCalls: 0, unknownTicketCalls: 0, cloudCalls: 0, cloudPrompts: [] as string[] };
(window as unknown as { __harness: typeof stats }).__harness = stats;
let diagAttempt = 0;
let gateAttempt = 0;
let gateCallInAttempt = 0;
let cloudAttempt = 0;

let prepAttempt = 0;
const device: OnDeviceModelLike = {
  initializeDeviceModel: async (onProgress) => {
    prepAttempt++;
    await sleep(DELAY);
    if (str('prep', 'ok') === 'fail' && appliesOn('prepFailAttempt', prepAttempt)) throw new Error('Simulated initialisation failure');
    onProgress?.(1);
  },
  generateContent: async (prompt) => {
    stats.deviceCalls++;
    await sleep(DELAY);
    const lines = prompt.split('\n');
    const instruction = lines[0];
    const text = JSON.parse(lines[lines.length - 1].replace(/^Ticket: /, '')) as string;
    const exp = expected.get(text);
    let out: string;
    let source = 'on_device';
    if (diagIndex.has(text)) {
      const i = diagIndex.get(text)!;
      if (i === 0) diagAttempt++;
      stats.diagCalls++;
      if (i === optNum('diagFail') && appliesOn('diagFailAttempt', diagAttempt)) throw new Error('Simulated on-device session crash');
      if (i === optNum('diagSource') && appliesOn('diagFailAttempt', diagAttempt)) source = 'in_cloud';
      out = i === optNum('diagInvalid') ? 'Sure! This looks like billing.' : i < num('diagErrors', 3) ? wrongFor(exp!) : exp!;
    } else if (valIndex.has(text)) {
      const i = valIndex.get(text)!;
      if (i === 0 && instruction === BASELINE.systemInstruction) {
        gateAttempt++;
        gateCallInAttempt = 0;
      }
      stats.gateCalls++;
      gateCallInAttempt++;
      if (gateCallInAttempt === optNum('gateFail') && appliesOn('gateFailAttempt', gateAttempt)) throw new Error('Simulated on-device session crash');
      const baselineWrong = i < 2;
      if (instruction === BASELINE.systemInstruction || instruction === C2) out = baselineWrong ? wrongFor(exp!) : exp!;
      else {
        const mode = str('gate', 'improve');
        const wrong = mode === 'improve' ? false : mode === 'regress' ? i < 4 : baselineWrong;
        out = wrong ? wrongFor(exp!) : exp!;
      }
    } else {
      stats.unknownTicketCalls++; // would indicate a holdout / unknown ticket reaching the executor
      out = 'BILLING_DISPUTE';
    }
    return { response: { text: () => out, inferenceSource: source } };
  }
};

const cloud: GenerativeModelLike = {
  generateContent: async (prompt) => {
    stats.cloudCalls++;
    stats.cloudPrompts.push(prompt);
    cloudAttempt++;
    await sleep(DELAY * 4);
    const mode = str('cloud', 'two');
    const failNow = appliesOn('cloudFailAttempt', cloudAttempt);
    if (mode === 'fail' && failNow) throw Object.assign(new Error('Failed to fetch'), { code: 'AI/fetch-error' });
    const body =
      mode === 'badjson' && failNow
        ? '{"candidates":[{"systemInstruction": "truncated'
        : JSON.stringify({
            candidates: [
              { systemInstruction: C1, rationale: 'Harness rationale one.' },
              ...(mode === 'one' ? [] : [{ systemInstruction: C2, rationale: 'Harness rationale two.' }])
            ]
          });
    return { response: { text: () => body, inferenceSource: 'in_cloud' } };
  }
};

const app = document.getElementById('app')!;
mountStage2(app, BASELINE, {
  runMode: 'SIMULATION_HARNESS',
  createOnDeviceClassifier: () =>
    new OnDeviceClassifier(device, {
      hasLanguageModelApi: () => str('prep', 'ok') !== 'unavailable',
      userActivationActive: () => true
    }),
  createCloudProposer: () => ({ proposer: new CloudRuleProposer(cloud, 'harness-fake-model'), modelName: 'harness-fake-model' })
});
