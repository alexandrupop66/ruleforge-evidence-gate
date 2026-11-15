import { CloudRuleProposer, type CloudRuleCandidate } from '../ai/cloudProposer';
import { readConfig } from '../ai/config';
import { runNanoDiagnostic, type NanoDiagnosticRun } from '../ai/diagnostic';
import { AiIntegrationError, classifyFirebaseError } from '../ai/errors';
import {
  buildDiagnosticExport,
  buildEvidenceExport,
  serializeEvidenceExport,
  type RunMode
} from '../ai/evidenceExport';
import { initFirebase, type FirebaseServices } from '../ai/firebaseClient';
import { OnDeviceClassifier } from '../ai/onDeviceClassifier';
import { selectCandidateOnValidation, type SelectionResult } from '../ai/selection';
import { getDatasetSplitCounts, getDiagnosticTickets, getValidationTickets } from '../core/dataset';
import type { RuleSet } from '../core/types';

export type UiSource = 'LOCAL_DETERMINISTIC' | 'IN_CLOUD' | 'ON_DEVICE' | 'UNAVAILABLE';
type Step = 'prep' | 'diag' | 'gen' | 'gate';
type Phase = 'IDLE' | 'RUNNING' | 'COMPLETE' | 'FAILED' | 'UNAVAILABLE';

export function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Model factories. The default uses real Firebase AI Logic. The browser test harness injects fake
 * model layers behind the real OnDeviceClassifier / CloudRuleProposer and sets runMode SIMULATION_HARNESS.
 */
export interface Stage2Deps {
  readonly runMode: RunMode;
  createOnDeviceClassifier(): OnDeviceClassifier;
  createCloudProposer(): { proposer: CloudRuleProposer; modelName: string };
}

/**
 * Explicit keys only. Referencing `import.meta.env` as a whole makes Vite inline EVERY VITE_* value
 * (including the App Check debug token) into the production bundle. The Firebase web config values are
 * public client identifiers by design; the debug token is not and is read only in dev builds.
 */
const env = (): Record<string, string | undefined> => ({
  VITE_FIREBASE_API_KEY: import.meta.env.VITE_FIREBASE_API_KEY,
  VITE_FIREBASE_AUTH_DOMAIN: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  VITE_FIREBASE_PROJECT_ID: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  VITE_FIREBASE_APP_ID: import.meta.env.VITE_FIREBASE_APP_ID,
  VITE_FIREBASE_MESSAGING_SENDER_ID: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  VITE_FIREBASE_STORAGE_BUCKET: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  VITE_FIREBASE_APPCHECK_SITE_KEY: import.meta.env.VITE_FIREBASE_APPCHECK_SITE_KEY,
  VITE_CLOUD_MODEL: import.meta.env.VITE_CLOUD_MODEL
});
const devDebugToken = (): string | undefined =>
  import.meta.env.DEV ? (import.meta.env.VITE_APPCHECK_DEBUG_TOKEN as string | undefined) : undefined;

function firebaseDeps(): Stage2Deps {
  let services: FirebaseServices | null = null;
  const get = (): FirebaseServices => {
    if (!services) services = initFirebase(readConfig(env()), devDebugToken());
    return services;
  };
  return {
    runMode: 'REAL_FIREBASE',
    createOnDeviceClassifier: () => new OnDeviceClassifier(get().createOnDeviceModel()),
    createCloudProposer: () => {
      const cfg = readConfig(env());
      return { proposer: new CloudRuleProposer(get().createCloudProposerModel(), cfg.cloudModel), modelName: cfg.cloudModel };
    }
  };
}

const STEP_LABEL: Record<Step, string> = {
  prep: 'Step 1 (prepare on-device model)',
  diag: 'Step 2 (Nano diagnostic)',
  gen: 'Step 3 (cloud candidates)',
  gate: 'Step 4 (Evidence Gate)'
};

interface State {
  source: UiSource;
  sourceNote: string;
  busy: string | null;
  error: AiIntegrationError | null;
  phase: Record<Step, Phase>;
  nanoRun: NanoDiagnosticRun | null;
  candidates: readonly CloudRuleCandidate[];
  selection: SelectionResult | null;
}

export function mountStage2(host: HTMLElement, baselineRule: RuleSet, deps: Stage2Deps = firebaseDeps()): void {
  const state: State = {
    source: 'LOCAL_DETERMINISTIC',
    sourceNote: 'Only the Stage 1 local lexical baseline has run. No AI inference yet.',
    busy: null,
    error: null,
    phase: { prep: 'IDLE', diag: 'IDLE', gen: 'IDLE', gate: 'IDLE' },
    nanoRun: null,
    candidates: [],
    selection: null
  };
  let onDevice: OnDeviceClassifier | null = null;
  const prepared = (): boolean => state.phase.prep === 'COMPLETE' && onDevice !== null;

  function start(step: Step, message: string): void {
    state.phase[step] = 'RUNNING';
    state.busy = message;
    state.error = null;
    render();
  }

  function fail(step: Step, e: unknown): void {
    const err = classifyFirebaseError(e);
    state.error = err;
    const unavailable = err.kind === 'CONFIG_MISSING' || err.kind === 'ON_DEVICE_UNAVAILABLE';
    state.phase[step] = step === 'prep' && unavailable ? 'UNAVAILABLE' : 'FAILED';
    if (unavailable) {
      state.source = 'UNAVAILABLE';
      state.sourceNote =
        err.kind === 'CONFIG_MISSING'
          ? 'Firebase is not configured.'
          : 'On-device model unavailable. Cloud is NOT used as a substitute.';
    } else {
      state.sourceNote = `${STEP_LABEL[step]} FAILED. Its results were discarded; nothing from it is shown.`;
    }
    state.busy = null;
    render();
  }

  async function prepareOnDevice(): Promise<void> {
    // A (re-)prepared model invalidates all evidence produced with the previous model instance:
    // discard it before starting, so neither a failed nor a successful re-preparation can leave old
    // diagnostic results, candidates, gate results or exports available. A fresh diagnostic is required.
    onDevice = null;
    state.nanoRun = null;
    state.candidates = [];
    state.selection = null;
    state.phase.diag = 'IDLE';
    state.phase.gen = 'IDLE';
    state.phase.gate = 'IDLE';
    state.source = 'LOCAL_DETERMINISTIC';
    state.sourceNote = 'No current AI results. Previous results (if any) were discarded; run the Nano diagnostic.';
    start('prep', 'Preparing on-device model (may download)...');
    try {
      const c = deps.createOnDeviceClassifier();
      await c.prepare((p) => {
        state.busy = `Downloading on-device model: ${(p * 100).toFixed(0)}%`;
        render();
      });
      onDevice = c;
      state.phase.prep = 'COMPLETE';
      state.busy = null;
      render();
    } catch (e) {
      fail('prep', e);
    }
  }

  async function runDiagnostic(): Promise<void> {
    if (!onDevice || !prepared()) return;
    // Everything downstream was derived from an older diagnostic run: discard it.
    state.nanoRun = null;
    state.candidates = [];
    state.selection = null;
    state.phase.gen = 'IDLE';
    state.phase.gate = 'IDLE';
    start('diag', 'Running Nano diagnostic on the 15 diagnostic tickets (on-device)...');
    try {
      state.nanoRun = await runNanoDiagnostic(getDiagnosticTickets(), onDevice, baselineRule);
      state.phase.diag = 'COMPLETE';
      state.source = 'ON_DEVICE';
      state.sourceNote = `Diagnostic predictions produced on-device (SDK-verified ON_DEVICE for all ${state.nanoRun.ticketCount} tickets).`;
      state.busy = null;
      render();
    } catch (e) {
      fail('diag', e);
    }
  }

  async function generateCandidates(): Promise<void> {
    const run = state.nanoRun;
    if (!run || run.errors.length === 0) return;
    state.candidates = [];
    state.selection = null;
    state.phase.gate = 'IDLE';
    start('gen', `Sending ${run.errors.length} Nano-misclassified diagnostic ticket(s) to the cloud proposer...`);
    try {
      const { proposer, modelName } = deps.createCloudProposer();
      state.candidates = await proposer.proposeCandidates(baselineRule, run.errors);
      state.phase.gen = 'COMPLETE';
      state.source = 'IN_CLOUD';
      state.sourceNote = `Candidates generated by ${modelName} (SDK-verified inference source: in_cloud).`;
      state.busy = null;
      render();
    } catch (e) {
      fail('gen', e);
    }
  }

  async function runGate(): Promise<void> {
    if (!onDevice || !prepared() || state.candidates.length === 0) return;
    state.selection = null;
    start('gate', `Running Evidence Gate: baseline + ${state.candidates.length} candidate(s) on the 15 validation tickets (on-device)...`);
    try {
      state.selection = await selectCandidateOnValidation(baselineRule, state.candidates, getValidationTickets(), onDevice);
      state.phase.gate = 'COMPLETE';
      state.source = 'ON_DEVICE';
      state.sourceNote = 'Gate predictions produced on-device (SDK-verified ON_DEVICE for every prediction).';
      state.busy = null;
      render();
    } catch (e) {
      fail('gate', e);
    }
  }

  /** User-triggered local download only. Nothing is uploaded or persisted remotely. */
  function download(kind: 'diagnostic' | 'validation', json: string): void {
    const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `ruleforge-${kind}-evidence-${new Date().toISOString().replace(/[:.]/g, '-')}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }
  function exportDiagnostic(): void {
    if (state.busy || !state.nanoRun) return;
    download('diagnostic', serializeEvidenceExport(buildDiagnosticExport(state.nanoRun, deps.runMode)));
  }
  function exportValidation(): void {
    if (state.busy || !state.selection) return;
    download('validation', serializeEvidenceExport(buildEvidenceExport(state.selection, state.nanoRun, deps.runMode)));
  }

  function statusText(step: Step): string {
    const p = state.phase[step];
    const run = state.nanoRun;
    if (p === 'RUNNING') return 'RUNNING';
    if (p === 'UNAVAILABLE') return 'UNAVAILABLE — this browser/device cannot run the on-device model';
    switch (step) {
      case 'prep':
        if (p === 'FAILED') return 'FAILED — see error above';
        return p === 'COMPLETE' ? 'COMPLETE — on-device model ready' : 'READY — click step 1';
      case 'diag':
        if (p === 'FAILED') return 'FAILED — no diagnostic results kept';
        if (run) return `COMPLETE — ${run.correctCount}/${run.ticketCount} correct, ${run.errors.length} error(s)`;
        return prepared() ? 'READY' : 'LOCKED — complete step 1';
      case 'gen':
        if (!run) return 'LOCKED — complete step 2';
        if (run.errors.length === 0) return 'NOT NEEDED — Nano made no diagnostic errors';
        if (p === 'FAILED') return 'FAILED — no candidates kept';
        return state.candidates.length ? `COMPLETE — ${state.candidates.length} candidate(s)` : 'READY';
      case 'gate': {
        if (p === 'FAILED') return 'FAILED — no gate results kept';
        const sel = state.selection;
        if (sel) return `COMPLETE — ${sel.outcomes.filter((o) => o.gate.passed).length}/${sel.outcomes.length} candidate(s) passed`;
        if (!state.candidates.length) return 'LOCKED — complete step 3';
        return prepared() ? 'READY' : 'LOCKED — on-device model not ready (step 1)';
      }
    }
  }

  function provenanceHtml(): string {
    const c = getDatasetSplitCounts();
    const n = state.nanoRun?.errors.length ?? 0;
    return `<details><summary>Data provenance (what is sent where)</summary><table><tbody>
      <tr><td>Diagnostic split (${c.diagnostic})</td><td>Classified on-device. Only the tickets Nano got wrong (${n}) are sent to the cloud proposer.</td></tr>
      <tr><td>Validation split (${c.validation})</td><td>On-device only (Evidence Gate). Never sent to the cloud.</td></tr>
      <tr><td>Holdout split (${c.holdout})</td><td>Not used. Never read, never sent.</td></tr>
      <tr><td>Stage 1 lexical baseline</td><td>LOCAL_DETERMINISTIC, display only. Never feeds rule optimisation.</td></tr>
    </tbody></table></details>`;
  }

  function diagnosticHtml(disabled: string): string {
    const run = state.nanoRun;
    if (!run) return '<p>No diagnostic results.</p>';
    const rows = run.results
      .map(
        (r) =>
          `<tr><td>${escapeHtml(r.ticketId)}</td><td>${r.expected}</td><td>${r.evidence.predicted}</td><td>${r.correct ? 'OK' : 'ERROR'}</td><td>${r.evidence.source}</td></tr>`
      )
      .join('');
    const head =
      run.errors.length === 0
        ? '<p><strong>Nano made no diagnostic errors: no diagnostic correction is needed.</strong> No errors or candidates are fabricated. Export the diagnostic evidence below.</p>'
        : `<p>Nano errors sent to the cloud proposer: <code>${run.errors.map((e) => escapeHtml(`${e.ticket.id} (expected ${e.ticket.expectedCategory}, Nano ${e.predicted})`)).join(', ')}</code></p>`;
    return `${head}<details><summary>Per-ticket diagnostic predictions (${run.ticketCount})</summary><table><thead><tr><th>Ticket</th><th>Expected</th><th>Nano predicted</th><th>Result</th><th>Source</th></tr></thead><tbody>${rows}</tbody></table></details>
      <p><button id="btn-export-diag" ${disabled}>Export diagnostic evidence (JSON)</button></p>`;
  }

  function candidatesHtml(): string {
    if (!state.candidates.length) return '<p>No candidates.</p>';
    const rows = state.candidates
      .map(
        (c) =>
          `<tr><td>${escapeHtml(c.id)}</td><td>${escapeHtml(c.systemInstruction)}</td><td>${escapeHtml(c.rationale)}</td><td>${escapeHtml(c.provenance.model)}; from ${c.provenance.diagnosticTicketIds.length} Nano error(s)</td></tr>`
      )
      .join('');
    return `<details><summary>Baseline instruction (${escapeHtml(baselineRule.id)})</summary><p>${escapeHtml(baselineRule.systemInstruction)}</p></details>
      <table><thead><tr><th>Id</th><th>Proposed instruction</th><th>Rationale</th><th>Provenance</th></tr></thead><tbody>${rows}</tbody></table>`;
  }

  function gateHtml(disabled: string): string {
    const sel = state.selection;
    if (!sel) return '<p>No gate results. The gate uses only real on-device predictions; none are simulated.</p>';
    const b = sel.baselineEvaluation;
    const summary = sel.outcomes
      .map((o) => {
        const n = (k: string) => o.comparisons.filter((c) => c.outcome === k).length;
        const reasons = o.gate.reasons.map((r) => `<li>${escapeHtml(r)}</li>`).join('');
        const rows = o.comparisons
          .map(
            (c) =>
              `<tr><td>${escapeHtml(c.ticketId)}</td><td>${c.expected}</td><td>${c.baseline.predicted}</td><td>${c.candidate.predicted}</td><td>${c.outcome}</td><td><code>${escapeHtml(c.baseline.rawOutput)}</code></td><td><code>${escapeHtml(c.candidate.rawOutput)}</code></td></tr>`
          )
          .join('');
        return `<div class="card"><p><strong>${escapeHtml(o.rule.id)}: ${o.gate.passed ? 'PASS' : 'FAIL'}</strong> — accuracy ${(o.gate.candidate.accuracy * 100).toFixed(1)}% (&Delta; ${o.gate.accuracyDelta}), macro-F1 ${o.gate.candidate.macroF1.toFixed(3)} (&Delta; ${o.gate.macroF1Delta}), invalid outputs ${o.gate.candidate.invalidOutputCount}</p>
          <p>Per-ticket: ${n('IMPROVED')} improved, ${n('REGRESSED')} regressed, ${n('UNCHANGED_CORRECT')} unchanged correct, ${n('UNCHANGED_INCORRECT')} unchanged wrong, ${n('CHANGED_STILL_INCORRECT')} changed but still wrong</p>
          <ul>${reasons}</ul>
          <details><summary>Per-ticket baseline vs candidate (${o.comparisons.length})</summary><table><thead><tr><th>Ticket</th><th>Expected</th><th>Baseline</th><th>Candidate</th><th>Change</th><th>Baseline raw</th><th>Candidate raw</th></tr></thead><tbody>${rows}</tbody></table></details></div>`;
      })
      .join('');
    return `<p>Baseline on validation: accuracy ${(b.accuracy * 100).toFixed(1)}%, macro-F1 ${b.macroF1.toFixed(3)}, invalid outputs ${b.invalidOutputCount}.</p>
      ${summary}
      <p>Selected: <strong>${sel.selected ? escapeHtml(sel.selected.rule.id) : 'none (no candidate passed the gate)'}</strong>. Validation split only; holdout untouched.</p>
      <p><button id="btn-export-val" ${disabled}>Export validation evidence (JSON)</button></p>`;
  }

  function render(): void {
    const busyAttr = state.busy ? 'disabled' : '';
    const run = state.nanoRun;
    const can = {
      prep: true,
      diag: prepared(),
      gen: !!run && run.errors.length > 0,
      gate: state.candidates.length > 0 && prepared()
    };
    const btn = (id: string, step: Step, label: string) =>
      `<button id="${id}" ${busyAttr} ${can[step] ? '' : 'disabled'}>${label}</button>`;
    const err = state.error
      ? `<div class="err" role="alert"><strong>${escapeHtml(state.error.kind)}</strong>: ${escapeHtml(state.error.message)}<br/><em>Recovery:</em> ${escapeHtml(state.error.recovery)}</div>`
      : '';
    const busy = state.busy ? `<p class="busy" aria-live="polite">${escapeHtml(state.busy)}</p>` : '';
    const sim =
      deps.runMode === 'SIMULATION_HARNESS'
        ? '<div class="err" role="note"><strong>SIMULATION HARNESS</strong>: fake models are injected. Nothing on this page is real AI inference or evidence.</div>'
        : '';

    const steps: Array<[Step, string, string]> = [
      ['prep', 'btn-prep', '1. Prepare on-device model'],
      ['diag', 'btn-diag', '2. Run Nano diagnostic'],
      ['gen', 'btn-gen', '3. Generate cloud candidates'],
      ['gate', 'btn-gate', '4. Run Evidence Gate']
    ];
    const stepRows = steps
      .map(([s, id, label]) => `<tr><td>${btn(id, s, label)}</td><td id="status-${s}"><strong>${escapeHtml(statusText(s))}</strong></td></tr>`)
      .join('');

    host.innerHTML = `
      <div class="card">
        <h2>Stage 2 — Firebase AI Logic hybrid loop</h2>
        ${sim}
        <p>Current execution source: <span class="badge" id="source-badge">${state.source}</span> <span id="source-note">${escapeHtml(state.sourceNote)}</span></p>
        <p>Run the four steps in order; each one unlocks the next. Re-running or failing a step discards everything derived from it.</p>
        <table><tbody>${stepRows}</tbody></table>
        ${busy}${err}
        ${provenanceHtml()}
        <h3>Step 2 — Nano diagnostic results</h3>
        ${diagnosticHtml(busyAttr)}
        <h3>Step 3 — Candidate rules</h3>
        ${candidatesHtml()}
        <h3>Step 4 — Evidence Gate (validation split)</h3>
        ${gateHtml(busyAttr)}
      </div>`;
    host.querySelector('#btn-prep')?.addEventListener('click', () => void prepareOnDevice());
    host.querySelector('#btn-diag')?.addEventListener('click', () => void runDiagnostic());
    host.querySelector('#btn-gen')?.addEventListener('click', () => void generateCandidates());
    host.querySelector('#btn-gate')?.addEventListener('click', () => void runGate());
    host.querySelector('#btn-export-diag')?.addEventListener('click', exportDiagnostic);
    host.querySelector('#btn-export-val')?.addEventListener('click', exportValidation);
  }

  render();
}
