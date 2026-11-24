import { CloudRuleProposer, type CloudRuleCandidate } from '../ai/cloudProposer';
import { readConfig } from '../ai/config';
import { runNanoDiagnostic, type NanoDiagnosticRun } from '../ai/diagnostic';
import { classifyFirebaseError, safeFirebaseFailureEvidence } from '../ai/errors';
import { buildDiagnosticExport, buildEvidenceExport } from '../ai/evidenceExport';
import { initFirebase, type FirebaseServices } from '../ai/firebaseClient';
import { OnDeviceClassifier } from '../ai/onDeviceClassifier';
import { selectCandidateOnValidation, type SelectionResult } from '../ai/selection';
import {
  assessValidationRepeats, BENCHMARK_ID, BENCHMARK_SHA256,
  DIAGNOSTIC_IDS, FROZEN_BASELINE_RULE, loadFrozenBenchmark,
  VALIDATION_IDS, type IndependentBenchmark
} from './independentBenchmark';

/**
 * ISOLATED EXPERIMENT: Vite dev route /experiments/independent-v1/.
 * No original dataset, lexical baseline, holdout, fake models, or cloud fallback.
 * Each primary step may execute once per page session. Errors are recorded, not silently retried.
 */
type Step = 'load' | 'prepare' | 'diagnostic' | 'cloud' | 'gate1' | 'gate2';
type StepStatus = 'READY' | 'LOCKED' | 'RUNNING' | 'COMPLETE' | 'FAILED' | 'NOT_NEEDED';
const order: readonly Step[] = ['load', 'prepare', 'diagnostic', 'cloud', 'gate1', 'gate2'];
const steps: Record<Step, StepStatus> = {
  load: 'READY', prepare: 'LOCKED', diagnostic: 'LOCKED',
  cloud: 'LOCKED', gate1: 'LOCKED', gate2: 'LOCKED'
};
let active = false;
let benchmark: IndependentBenchmark | null = null;
let executor: OnDeviceClassifier | null = null;
let diagnostic: NanoDiagnosticRun | null = null;
let candidates: readonly CloudRuleCandidate[] = [];
let gate1: SelectionResult | null = null;
let gate2: SelectionResult | null = null;
let services: FirebaseServices | null = null;

function getServices(): FirebaseServices {
  if (!services) {
    // Explicit allowlist: never spread all import.meta.env (debug token is sensitive).
    const cfg = readConfig({
      VITE_FIREBASE_API_KEY: import.meta.env.VITE_FIREBASE_API_KEY,
      VITE_FIREBASE_AUTH_DOMAIN: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
      VITE_FIREBASE_PROJECT_ID: import.meta.env.VITE_FIREBASE_PROJECT_ID,
      VITE_FIREBASE_APP_ID: import.meta.env.VITE_FIREBASE_APP_ID,
      VITE_FIREBASE_MESSAGING_SENDER_ID: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
      VITE_FIREBASE_STORAGE_BUCKET: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
      VITE_FIREBASE_APPCHECK_SITE_KEY: import.meta.env.VITE_FIREBASE_APPCHECK_SITE_KEY,
      VITE_CLOUD_MODEL: import.meta.env.VITE_CLOUD_MODEL
    });
    const debugToken: string | undefined = import.meta.env.DEV ? (import.meta.env.VITE_APPCHECK_DEBUG_TOKEN as string | undefined) : undefined;
    services = initFirebase(cfg, debugToken);
  }
  return services;
}

function getElement<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error('Missing runner element: ' + id);
  return el as T;
}

function say(message: string, details?: unknown): void {
  getElement('status').textContent = message;
  if (details !== undefined) {
    getElement<HTMLPreElement>('details').textContent = JSON.stringify(details, null, 2);
  }
}

function render(): void {
  for (const step of order) {
    const btn = getElement<HTMLButtonElement>('step-' + step);
    btn.disabled = active || steps[step] !== 'READY';
    getElement('state-' + step).textContent = steps[step];
  }
}

function saveJson(suffix: string, data: unknown): void {
  const content = JSON.stringify(data, null, 2);
  const blob = new Blob([content], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'ruleforge-independent-v1-' + suffix + '.json';
  document.body.append(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function evidence(kind: string, value: unknown): void {
  saveJson(kind, {
    schemaVersion: 'ruleforge.independent.runner.v1',
    benchmarkId: BENCHMARK_ID,
    benchmarkSha256: BENCHMARK_SHA256,
    codeBaseline: 'bcacbd2d40d61bdfcc3a999a9890207e7d141809',
    runMode: 'REAL_FIREBASE',
    recordedAtIso: new Date().toISOString(),
    ...((typeof value === 'object' && value !== null) ? value : { result: value })
  });
}

async function execute(step: Step, action: () => Promise<void>): Promise<void> {
  if (active || steps[step] !== 'READY') return;
  active = true;
  steps[step] = 'RUNNING';
  render();
  say(step + ' in progress; do not reload or repeat completed steps.');
  try {
    await action();
    steps[step] = 'COMPLETE';
  } catch (err) {
    // Preflight file/review errors are not inference attempts and may be corrected.
    if (step === 'load') {
      steps.load = 'READY';
      say('Benchmark preflight rejected: ' + (err instanceof Error ? err.message : String(err)));
      return;
    }
    steps[step] = 'FAILED';
    const e = classifyFirebaseError(err);
    const failure = safeFirebaseFailureEvidence(e);
    say(step + ' FAILED [' + e.kind + ']' +
      (failure.httpStatus !== undefined ? ' HTTP ' + failure.httpStatus : '') +
      '. Attempt recorded. Do not retry in this frozen experiment.');
    // The export contains ONLY whitelisted metadata: never the raw SDK message,
    // request URL, headers, prompts or App Check credentials.
    saveJson('failure-' + step, {
      schemaVersion: 'ruleforge.independent.failure.v1',
      benchmarkId: BENCHMARK_ID,
      benchmarkSha256: BENCHMARK_SHA256,
      step, failedAtIso: new Date().toISOString(),
      ...failure,
      runMode: 'REAL_FIREBASE',
      note: 'No partial batch was accepted. This failed attempt counts; do not silently retry.'
    });
  } finally {
    active = false;
    render();
  }
}

getElement('step-load').addEventListener('click', () => void execute('load', async () => {
  const file = getElement<HTMLInputElement>('benchmark-file').files?.[0];
  if (!file) throw new Error('Select benchmark_tickets_v1.json from the original archive.');
  if (!getElement<HTMLInputElement>('label-review').checked) {
    throw new Error('Independent human gold-label review must be acknowledged before inference.');
  }
  benchmark = await loadFrozenBenchmark(file);
  steps.prepare = 'READY';
  say('30 frozen tickets verified by SHA-256. Original data and holdout remain untouched.', {
    benchmarkId: benchmark.benchmarkId, sha256: benchmark.sha256,
    diagnostic: benchmark.diagnostic.length, validation: benchmark.validation.length
  });
}));

getElement('step-prepare').addEventListener('click', () => void execute('prepare', async () => {
  // initializeDeviceModel must start inside the click-driven action for user activation.
  executor = new OnDeviceClassifier(getServices().createOnDeviceModel());
  await executor.prepare();
  steps.diagnostic = 'READY';
  say('Gemini Nano prepared via Firebase AI Logic. No cloud fallback.');
}));

getElement('step-diagnostic').addEventListener('click', () => void execute('diagnostic', async () => {
  if (!benchmark || !executor) throw new Error('Not ready.');
  diagnostic = await runNanoDiagnostic(
    benchmark.diagnostic, executor, FROZEN_BASELINE_RULE,
    () => new Date(), DIAGNOSTIC_IDS
  );
  evidence('diagnostic-first', { ...buildDiagnosticExport(diagnostic, 'REAL_FIREBASE') });
  if (diagnostic.errors.length === 0) {
    steps.cloud = 'NOT_NEEDED';
    steps.gate1 = 'NOT_NEEDED';
    steps.gate2 = 'NOT_NEEDED';
    say('CEILING: zero diagnostic errors. Stop. No cloud proposal permitted.', {
      correct: diagnostic.correctCount, total: diagnostic.ticketCount, source: diagnostic.source
    });
  } else {
    steps.cloud = 'READY';
    say('First diagnostic is frozen. Cloud can receive ONLY these real Nano errors.', {
      correct: diagnostic.correctCount, errors: diagnostic.errors.map((x) => x.ticket.id)
    });
  }
}));

getElement('step-cloud').addEventListener('click', () => {
  if (!diagnostic || diagnostic.errors.length === 0) return;
  const allowed = window.confirm(
    'Authorize this single cloud request containing ' + diagnostic.errors.length +
    ' synthetic diagnostic ticket text(s), expected labels, and Nano predictions? ' +
    'No validation/holdout text is sent.'
  );
  if (!allowed) return;
  void execute('cloud', async () => {
    if (!diagnostic) throw new Error('No completed diagnostic.');
    // CloudRuleProposer independently rejects hand-built or simulated diagnostic lists.
    const config = readConfig({
      VITE_FIREBASE_API_KEY: import.meta.env.VITE_FIREBASE_API_KEY,
      VITE_FIREBASE_AUTH_DOMAIN: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
      VITE_FIREBASE_PROJECT_ID: import.meta.env.VITE_FIREBASE_PROJECT_ID,
      VITE_FIREBASE_APP_ID: import.meta.env.VITE_FIREBASE_APP_ID,
      VITE_FIREBASE_MESSAGING_SENDER_ID: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
      VITE_FIREBASE_STORAGE_BUCKET: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
      VITE_FIREBASE_APPCHECK_SITE_KEY: import.meta.env.VITE_FIREBASE_APPCHECK_SITE_KEY,
      VITE_CLOUD_MODEL: import.meta.env.VITE_CLOUD_MODEL
    });
    const proposer = new CloudRuleProposer(getServices().createCloudProposerModel(), config.cloudModel);
    candidates = await proposer.proposeCandidates(FROZEN_BASELINE_RULE, diagnostic.errors);
    evidence('cloud-candidates', {
      diagnosticErrorTicketIds: diagnostic.errors.map((x) => x.ticket.id),
      cloudModel: config.cloudModel,
      candidates: candidates.map((x) => ({
        id: x.id, version: x.version, systemInstruction: x.systemInstruction,
        rationale: x.rationale, provenance: x.provenance
      }))
    });
    steps.gate1 = 'READY';
    say('Cloud candidates frozen; generate no more candidates.', { candidateIds: candidates.map((x) => x.id) });
  });
});

getElement('step-gate1').addEventListener('click', () => void execute('gate1', async () => {
  if (!benchmark || !executor || !diagnostic || candidates.length === 0) throw new Error('Not ready.');
  gate1 = await selectCandidateOnValidation(
    FROZEN_BASELINE_RULE, candidates, benchmark.validation, executor, VALIDATION_IDS
  );
  evidence('validation-1', { ...buildEvidenceExport(gate1, diagnostic, 'REAL_FIREBASE') });
  steps.gate2 = 'READY';
  say('Validation run 1 archived. Run 2 without changing models, settings, or candidates.', {
    outcomes: gate1.outcomes.map((x) => ({ id: x.rule.id, passed: x.gate.passed, deltaF1: x.gate.macroF1Delta }))
  });
}));

getElement('step-gate2').addEventListener('click', () => void execute('gate2', async () => {
  if (!benchmark || !executor || !diagnostic || candidates.length === 0 || !gate1) throw new Error('Not ready.');
  gate2 = await selectCandidateOnValidation(
    FROZEN_BASELINE_RULE, candidates, benchmark.validation, executor, VALIDATION_IDS
  );
  const verdict = assessValidationRepeats(gate1, gate2);
  // Single archive download per click: browser multi-download restrictions must not drop the verdict.
  evidence('validation-2-and-verdict', {
    validation: buildEvidenceExport(gate2, diagnostic, 'REAL_FIREBASE'),
    verdict,
    status: verdict.anyStableImprovement
      ? 'REPRODUCIBLE_VALIDATION_IMPROVEMENT_ONLY'
      : 'NO_DEMONSTRATED_IMPROVEMENT',
    holdoutExecuted: false,
    disclaimer: 'This benchmark used a small targeted synthetic validation cohort, not an untouched final holdout.'
  });
  say(
    verdict.anyStableImprovement
      ? 'Validation improvement repeated. NOT a holdout/generalisation claim.'
      : 'NO DEMONSTRATED IMPROVEMENT. Do not tune or repeat selectively.',
    verdict
  );
}));

render();
say('Independent benchmark V1. Load the frozen JSON and acknowledge the independent label review. No inference has occurred.');
