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
import './theme.css';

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

  // Persistent shell: created once, never replaced by render(), so the aria-live region keeps announcing.
  host.innerHTML = `<section class="card" id="stage2" aria-labelledby="s2-title">
    <div id="live" class="sr-only" role="status" aria-live="polite" aria-atomic="true"></div>
    <div id="s2-view"></div></section>`;
  const view = host.querySelector<HTMLElement>('#s2-view') as HTMLElement;
  const live = host.querySelector<HTMLElement>('#live') as HTMLElement;
  const isSim = deps.runMode === 'SIMULATION_HARNESS';
  const openKeys = new Set<string>(); // expanded <details> survive re-rendering
  let focusIntent: string | null = null; // button the user last activated
  let focusError = false; // move focus to the error alert after a failure

  function announce(message: string): void {
    live.textContent = '';
    window.setTimeout(() => {
      live.textContent = isSim ? `SIMULATION, fake models. ${message}` : message;
    }, 30);
  }

  function start(step: Step, message: string): void {
    state.phase[step] = 'RUNNING';
    state.busy = message;
    state.error = null;
    announce(`${STEP_LABEL[step]} started. ${message}`);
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
    focusError = true;
    announce(`${STEP_LABEL[step]} failed: ${err.kind}. ${err.recovery}`);
    render();
  }

  function done(step: Step): void {
    state.busy = null;
    announce(`${STEP_LABEL[step]}: ${statusText(step)}`);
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
      done('prep');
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
      state.sourceNote = isSim
        ? `SIMULATION: ${state.nanoRun.ticketCount} diagnostic predictions came from a fake model, not real on-device inference.`
        : `Diagnostic predictions produced on-device (SDK-verified ON_DEVICE for all ${state.nanoRun.ticketCount} tickets).`;
      done('diag');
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
      state.sourceNote = isSim
        ? `SIMULATION: candidates came from a fake model (${modelName}), not a real cloud AI.`
        : `Candidates generated by ${modelName} (SDK-verified inference source: in_cloud).`;
      done('gen');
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
      state.sourceNote = isSim
        ? 'SIMULATION: gate predictions came from a fake model, not real on-device inference.'
        : 'Gate predictions produced on-device (SDK-verified ON_DEVICE for every prediction).';
      done('gate');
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
    return `<details data-key="prov"><summary>Data provenance (what is sent where)</summary><div class="tablewrap"><table><tbody>
      <tr><td>Diagnostic split (${c.diagnostic})</td><td>Classified on-device. Only the tickets Nano got wrong (${n}) are sent to the cloud proposer.</td></tr>
      <tr><td>Validation split (${c.validation})</td><td>On-device only (Evidence Gate). Never sent to the cloud.</td></tr>
      <tr><td>Holdout split (${c.holdout})</td><td>Not used. Never read, never sent.</td></tr>
      <tr><td>Stage 1 lexical baseline</td><td>LOCAL_DETERMINISTIC, display only. Never feeds rule optimisation.</td></tr>
    </tbody></table></div></details>`;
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
    return `${head}<details data-key="diag-rows"><summary>Per-ticket diagnostic predictions (${run.ticketCount})</summary><div class="tablewrap" tabindex="0" role="region" aria-label="Per-ticket diagnostic predictions"><table><thead><tr><th>Ticket</th><th>Expected</th><th>Nano predicted</th><th>Result</th><th>Source</th></tr></thead><tbody>${rows}</tbody></table></div></details>
      <p><button id="btn-export-diag" class="export" ${disabled}>Export diagnostic evidence (JSON)</button></p>`;
  }

  function candidatesHtml(): string {
    if (!state.candidates.length) return '<p>No candidates.</p>';
    const rows = state.candidates
      .map(
        (c) =>
          `<tr><td>${escapeHtml(c.id)}</td><td>${escapeHtml(c.systemInstruction)}</td><td>${escapeHtml(c.rationale)}</td><td>${escapeHtml(c.provenance.model)}; from ${c.provenance.diagnosticTicketIds.length} Nano error(s)</td></tr>`
      )
      .join('');
    return `<details data-key="baseline-rule"><summary>Baseline instruction (${escapeHtml(baselineRule.id)})</summary><p>${escapeHtml(baselineRule.systemInstruction)}</p></details>
      <div class="tablewrap" tabindex="0" role="region" aria-label="Candidate rules"><table><thead><tr><th>Id</th><th>Proposed instruction</th><th>Rationale</th><th>Provenance</th></tr></thead><tbody>${rows}</tbody></table></div>`;
  }

  function gateHtml(disabled: string): string {
    const sel = state.selection;
    if (!sel) {
      return isSim
        ? '<p>No gate results. SIMULATION: any results shown here would come from fake models, not real inference.</p>'
        : '<p>No gate results. The gate uses only real on-device predictions; none are simulated.</p>';
    }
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
          <details data-key="gate-${escapeHtml(o.rule.id)}"><summary>Per-ticket baseline vs candidate (${o.comparisons.length})</summary><div class="tablewrap" tabindex="0" role="region" aria-label="Per-ticket comparison for ${escapeHtml(o.rule.id)}"><table><thead><tr><th>Ticket</th><th>Expected</th><th>Baseline</th><th>Candidate</th><th>Change</th><th>Baseline raw</th><th>Candidate raw</th></tr></thead><tbody>${rows}</tbody></table></div></details></div>`;
      })
      .join('');
    return `<p>Baseline on validation: accuracy ${(b.accuracy * 100).toFixed(1)}%, macro-F1 ${b.macroF1.toFixed(3)}, invalid outputs ${b.invalidOutputCount}.</p>
      ${summary}
      <p>Selected: <strong>${sel.selected ? escapeHtml(sel.selected.rule.id) : 'none (no candidate passed the gate)'}</strong>. Validation split only; holdout untouched.</p>
      <p><button id="btn-export-val" class="export" ${disabled}>Export validation evidence (JSON)</button></p>`;
  }

  const pct = (x: number): string => `${(x * 100).toFixed(1)}%`;
  const signed = (x: number, unit: string, digits: number): string => `${x > 0 ? '+' : ''}${x.toFixed(digits)}${unit}`;

  const stateOf = (step: Step): string => {
    const w = statusText(step).split(/[ —]/)[0];
    return w === 'COMPLETE' ? 'completed' : w === 'NOT' ? 'skipped' : w.toLowerCase();
  };

  /** The badge reflects the last SUCCESSFUL source, never the step that failed. */
  function sourceCaveat(): string {
    const failed = (['prep', 'diag', 'gen', 'gate'] as Step[]).some((x) => state.phase[x] === 'FAILED' || state.phase[x] === 'UNAVAILABLE');
    if (!failed) return '';
    return '<p class="muted" id="source-caveat">A step failed. It produced no results; the badge above shows the last successful inference source (or LOCAL_DETERMINISTIC if none), not the failed step.</p>';
  }

  /** What the user should do next, derived only from the current state. */
  function nextAction(): { text: string; tier: 'device' | 'cloud' | 'bad' | 'ok' } {
    const run = state.nanoRun;
    if (state.busy) return { text: `Working — ${state.busy}`, tier: 'device' };
    const failed = (['prep', 'diag', 'gen', 'gate'] as Step[]).find((s) => state.phase[s] === 'FAILED' || state.phase[s] === 'UNAVAILABLE');
    if (failed) return { text: `${STEP_LABEL[failed]} did not finish. Read the error below, then run that step again.`, tier: 'bad' };
    if (!prepared()) return { text: 'Click “1. Prepare on-device model” to begin.', tier: 'device' };
    if (!run) return { text: 'Click “2. Run Nano diagnostic”.', tier: 'device' };
    if (run.errors.length === 0) return { text: 'Nano made no mistakes, so nothing needs fixing. You can export the diagnostic evidence.', tier: 'ok' };
    if (!state.candidates.length) return { text: 'Click “3. Generate cloud candidates”. Only the tickets Nano got wrong are sent to the cloud.', tier: 'cloud' };
    if (!state.selection) return { text: 'Click “4. Run Evidence Gate” to test the candidates on separate tickets.', tier: 'device' };
    return state.selection.selected
      ? { text: 'Done. A candidate was approved — review the decision and export the evidence.', tier: 'ok' }
      : { text: 'Done. No candidate was approved — review why below, then export the evidence if needed.', tier: 'bad' };
  }

  /** Prominent verdict. Every number comes from the current run; nothing is hardcoded. */
  function decisionHtml(): string {
    const sel = state.selection;
    const run = state.nanoRun;
    if (!sel) {
      let msg = 'The Evidence Gate has not run yet. No candidate is approved.';
      if (state.phase.gate === 'FAILED') msg = 'The Evidence Gate failed, so there is no decision. See the error above.';
      else if (run && run.errors.length === 0) {
        msg = `Nano classified all ${run.ticketCount} diagnostic tickets correctly, so no correction is needed and no candidate was generated.`;
      }
      return `<div class="decision" data-verdict="none" id="decision"><h3>Decision: none yet</h3><p>${escapeHtml(msg)}</p></div>`;
    }
    const b = sel.baselineEvaluation;
    const approved = sel.selected !== null;
    const simTag = isSim ? ' (SIMULATION)' : '';
    const simNote = isSim
      ? '<p><strong>SIMULATION:</strong> this verdict comes from fake models. It is not real AI evidence.</p>'
      : '';
    const blocks = sel.outcomes
      .map((o) => {
        const n = (k: string) => o.comparisons.filter((c) => c.outcome === k).length;
        const net = n('IMPROVED') - n('REGRESSED');
        const why = o.gate.reasons.map((r) => `<li>${escapeHtml(r)}</li>`).join('');
        return `<div class="cmp"><h4>${escapeHtml(o.rule.id)} — ${o.gate.passed ? 'passed' : 'failed'} the gate</h4>
          <div class="tablewrap" tabindex="0" role="region" aria-label="Metrics for ${escapeHtml(o.rule.id)}"><table><thead><tr><th>Metric (validation tickets)</th><th>Baseline</th><th>Candidate</th><th>Change</th></tr></thead><tbody>
            <tr><td>Accuracy</td><td>${pct(b.accuracy)}</td><td>${pct(o.gate.candidate.accuracy)}</td><td>${signed((o.gate.candidate.accuracy - b.accuracy) * 100, ' pts', 1)}</td></tr>
            <tr><td>Macro-F1</td><td>${b.macroF1.toFixed(3)}</td><td>${o.gate.candidate.macroF1.toFixed(3)}</td><td>${signed(o.gate.candidate.macroF1 - b.macroF1, '', 3)}</td></tr>
            <tr><td>Invalid outputs</td><td>${b.invalidOutputCount}</td><td>${o.gate.candidate.invalidOutputCount}</td><td>${signed(o.gate.candidate.invalidOutputCount - b.invalidOutputCount, '', 0)}</td></tr>
            <tr><td>Tickets improved vs regressed</td><td colspan="2">${n('IMPROVED')} improved, ${n('REGRESSED')} regressed</td><td>${signed(net, '', 0)} net</td></tr>
          </tbody></table></div>${why ? `<p>Gate reasons:</p><ul>${why}</ul>` : ''}</div>`;
      })
      .join('');
    const head = approved
      ? `<h3>Decision: APPROVED${simTag}</h3><p><strong>${escapeHtml(sel.selected!.rule.id)}</strong> passed the Evidence Gate and beats the baseline on the ${b.totalTickets} validation tickets.</p>
        <p><strong>Approved means validation passed. It does not mean approved for production or deployment.</strong> The result rests on ${b.totalTickets} validation tickets only; the holdout split is untouched and no deployment decision has been made.</p>${simNote}`
      : `<h3>Decision: REJECTED${simTag}</h3>${simNote}<p><strong>No candidate passed the Evidence Gate</strong>, so the baseline rule stays. The numbers from this run show why:</p>`;
    return `<div class="decision" data-verdict="${approved ? 'approved' : 'rejected'}" id="decision">${head}${blocks}</div>`;
  }

  const STEPS: Array<{ step: Step; id: string; label: string; name: string; tier: 'device' | 'cloud'; what: () => string }> = [
    { step: 'prep', id: 'btn-prep', label: '1. Prepare on-device model', name: 'Nano', tier: 'device', what: () => 'Gets the on-device AI (Gemini Nano) ready in this browser. It may need to download first.' },
    { step: 'diag', id: 'btn-diag', label: '2. Run Nano diagnostic', name: 'Diagnostic', tier: 'device', what: () => `Nano classifies the ${getDatasetSplitCounts().diagnostic} diagnostic tickets on this device to find its mistakes.` },
    { step: 'gen', id: 'btn-gen', label: '3. Generate cloud candidates', name: 'Cloud', tier: 'cloud', what: () => 'The cloud AI sees only the tickets Nano got wrong and proposes improved rules.' },
    { step: 'gate', id: 'btn-gate', label: '4. Run Evidence Gate', name: 'Evidence Gate', tier: 'device', what: () => `Tests the baseline and each candidate on the ${getDatasetSplitCounts().validation} validation tickets, on-device.` }
  ];

  /** A details key is live only while the results it shows still exist; discarded results never re-open. */
  function isLiveKey(key: string): boolean {
    if (key === 'diag-rows') return state.nanoRun !== null;
    if (key === 'baseline-rule') return state.candidates.length > 0;
    if (key.startsWith('gate-')) return !!state.selection?.outcomes.some((o) => `gate-${o.rule.id}` === key);
    return true;
  }

  interface UiSnapshot { focusKey: string | null; scrollY: number; lost: boolean }

  function captureUi(): UiSnapshot {
    view.querySelectorAll('details[data-key]').forEach((d) => {
      const k = (d as HTMLElement).dataset.key as string;
      if ((d as HTMLDetailsElement).open && isLiveKey(k)) openKeys.add(k);
      else openKeys.delete(k);
    });
    const ae = document.activeElement as HTMLElement | null;
    const inside = !!ae && ae !== document.body && view.contains(ae);
    let focusKey: string | null = null;
    if (inside && ae) {
      if (ae.tagName === 'SUMMARY') focusKey = `summary:${(ae.parentElement as HTMLElement).dataset.key ?? ''}`;
      else if (ae.id && !ae.id.startsWith('step-card-')) focusKey = `id:${ae.id}`;
    }
    return { focusKey, scrollY: window.scrollY, lost: !inside && (ae === document.body || ae === null) };
  }

  function restoreUi(ui: UiSnapshot): void {
    view.querySelectorAll('details[data-key]').forEach((d) => {
      if (openKeys.has((d as HTMLElement).dataset.key as string)) (d as HTMLDetailsElement).open = true;
    });
    const focusEl = (el: Element | null): boolean => {
      if (!el || (el as HTMLButtonElement).disabled) return false;
      (el as HTMLElement).focus({ preventScroll: true });
      return document.activeElement === el;
    };
    const alert = view.querySelector<HTMLElement>('#s2-error');
    if (focusError && alert) {
      focusError = false;
      alert.focus();
      return;
    }
    focusError = false;
    let ok = false;
    if (ui.focusKey?.startsWith('summary:')) ok = focusEl(view.querySelector(`details[data-key="${ui.focusKey.slice(8)}"] > summary`));
    else if (ui.focusKey?.startsWith('id:')) ok = focusEl(view.querySelector(`#${ui.focusKey.slice(3)}`));
    if (!ok && focusIntent && (ui.focusKey !== null || ui.lost || document.activeElement === document.body)) {
      // The activated button was disabled/removed: use it once enabled again, otherwise its step card.
      ok = focusEl(view.querySelector(`#${focusIntent}`));
      if (!ok) {
        const s = STEPS.find((x) => x.id === focusIntent);
        if (s) focusEl(view.querySelector(`#step-card-${s.step}`));
      }
    }
    if (window.scrollY !== ui.scrollY) window.scrollTo(0, ui.scrollY);
  }

  function render(): void {
    const ui = captureUi();
    const busyAttr = state.busy ? 'disabled' : '';
    const run = state.nanoRun;
    const can = {
      prep: true,
      diag: prepared(),
      gen: !!run && run.errors.length > 0,
      gate: state.candidates.length > 0 && prepared()
    };
    const err = state.error
      ? `<div class="err" id="s2-error" role="alert" tabindex="-1"><strong>${escapeHtml(state.error.kind)}</strong>: ${escapeHtml(state.error.message)}<br/><em>Recovery:</em> ${escapeHtml(state.error.recovery)}</div>`
      : '';
    const busy = state.busy ? `<p class="busy">${escapeHtml(state.busy)}</p>` : '';
    const sim =
      deps.runMode === 'SIMULATION_HARNESS'
        ? '<div class="err" role="note"><strong>SIMULATION HARNESS</strong>: fake models are injected. Nothing on this page is real AI inference or evidence.</div>'
        : '';
    const na = nextAction();

    const cards = STEPS.map((d) => {
      const st = stateOf(d.step);
      return `<li class="step" id="step-card-${d.step}" tabindex="-1" data-tier="${d.tier}" data-state="${st}" aria-labelledby="step-title-${d.step}">
        <span class="num">STEP ${d.label.charAt(0)} · <span class="tier tier-${d.tier}">${d.tier === 'cloud' ? 'Cloud AI' : 'On-device AI'}</span></span>
        <h3 id="step-title-${d.step}">${d.name}</h3>
        <p class="what">${escapeHtml(isSim ? 'SIMULATION — fake model. ' + d.what() : d.what())}</p>
        <button id="${d.id}" ${busyAttr} ${can[d.step] ? '' : 'disabled'}>${d.label}</button>
        <div id="status-${d.step}" class="step-status" data-state="${st}"><strong>${escapeHtml(statusText(d.step))}</strong></div>
      </li>`;
    }).join('');

    view.innerHTML = `
        <h2 id="s2-title">Stage 2 — Firebase AI Logic hybrid loop</h2>
        ${sim}
        <p>Last successful inference source: <span class="badge" id="source-badge">${state.source}</span> <span id="source-note">${escapeHtml(state.sourceNote)}</span></p>
        ${sourceCaveat()}
        <div class="next" id="next-action" data-tier="${na.tier}"><strong>Next</strong><span>${escapeHtml(na.text)}</span></div>
        <p class="muted">Run the four steps in order; each one unlocks the next. Re-running or failing a step discards everything derived from it.</p>
        <ol class="flow" aria-label="Workflow: Nano, Diagnostic, Cloud, Evidence Gate">${cards}</ol>
        ${busy}${err}
        ${decisionHtml()}
        ${provenanceHtml()}
        <h3>Step 2 — Nano diagnostic results</h3>
        ${diagnosticHtml(busyAttr)}
        <h3>Step 3 — Candidate rules</h3>
        ${candidatesHtml()}
        <h3>Step 4 — Evidence Gate (validation split)</h3>
        ${gateHtml(busyAttr)}`;
    restoreUi(ui);
  }

  view.addEventListener('click', (ev) => {
    const b = (ev.target as HTMLElement).closest('button');
    if (!b || b.disabled) return;
    if (b.id.startsWith('btn-') && !b.id.startsWith('btn-export')) focusIntent = b.id;
    switch (b.id) {
      case 'btn-prep': void prepareOnDevice(); break;
      case 'btn-diag': void runDiagnostic(); break;
      case 'btn-gen': void generateCandidates(); break;
      case 'btn-gate': void runGate(); break;
      case 'btn-export-diag': exportDiagnostic(); break;
      case 'btn-export-val': exportValidation(); break;
    }
  });

  render();
}
