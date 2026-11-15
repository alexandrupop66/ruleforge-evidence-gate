import { describe, expect, it } from 'vitest';
import { CloudRuleProposer, buildProposalPrompt, type GenerativeModelLike } from '../src/ai/cloudProposer';
import { isNanoDiagnosticErrorList, runNanoDiagnostic } from '../src/ai/diagnostic';
import { AiIntegrationError } from '../src/ai/errors';
import { buildEvidenceExport, serializeEvidenceExport } from '../src/ai/evidenceExport';
import { MAX_RAW_OUTPUT_CHARS, selectCandidateOnValidation } from '../src/ai/selection';
import { LexicalBaselineClassifier, classifyBatch } from '../src/core/baselineClassifier';
import { getDiagnosticTickets, getValidationTickets } from '../src/core/dataset';
import { evaluatePredictions, runEvidenceGate } from '../src/core/evidenceGate';
import type { ExecutionSource, RuleSet, TicketCategory, TicketClassifier } from '../src/core/types';
import { TICKET_CATEGORIES } from '../src/core/types';

const BASE: RuleSet = { id: 'rule-v0', version: '0', systemInstruction: 'Classify the ticket.', createdAtIso: '2026-11-15T00:00:00.000Z' };
const diag = getDiagnosticTickets();
const val = getValidationTickets();
const expectedByText = new Map<string, TicketCategory>([...diag, ...val].map((t) => [t.text, t.expectedCategory]));
const wrongFor = (c: TicketCategory): TicketCategory => TICKET_CATEGORIES.find((x) => x !== c)!;

/** Fake executor: `answer(ruleId, ticketText, expected)` returns the raw model output. */
function fakeExecutor(
  answer: (ruleId: string, text: string, expected: TicketCategory) => string,
  source: ExecutionSource = 'ON_DEVICE'
): TicketClassifier {
  return {
    classify: async (text, rule) => ({ rawOutput: answer(rule.id, text, expectedByText.get(text)!), latencyMs: 1, source })
  };
}

const GOOD_JSON = JSON.stringify({
  candidates: [{ systemInstruction: 'Prefer BILLING_DISPUTE when money is mentioned.', rationale: 'Fix billing.' }]
});
function countingCloud() {
  const calls = { n: 0, prompts: [] as string[] };
  const model: GenerativeModelLike = {
    generateContent: async (p) => {
      calls.n++;
      calls.prompts.push(p);
      return { response: { text: () => GOOD_JSON, inferenceSource: 'in_cloud' } };
    }
  };
  return { model, calls };
}

describe('P1 — Nano diagnostic workflow', () => {
  it('classifies all 15 diagnostic tickets and builds errors only from ON_DEVICE misclassifications', async () => {
    const wrong = new Set(diag.slice(0, 4).map((t) => t.text));
    const run = await runNanoDiagnostic(diag, fakeExecutor((_r, t, e) => (wrong.has(t) ? wrongFor(e) : e)), BASE);
    expect(run.source).toBe('ON_DEVICE');
    expect(diag).toHaveLength(15);
    expect(run.ticketCount).toBe(15);
    expect(run.results).toHaveLength(15);
    expect(run.results.every((r) => r.evidence.source === 'ON_DEVICE')).toBe(true);
    expect(run.errors.map((e) => e.ticket.id)).toEqual(diag.slice(0, 4).map((t) => t.id));
    expect(run.correctCount).toBe(11);
    expect(isNanoDiagnosticErrorList(run.errors)).toBe(true);
  });

  it('zero errors: reports no correction needed, fabricates nothing, and the proposer refuses to run', async () => {
    const run = await runNanoDiagnostic(diag, fakeExecutor((_r, _t, e) => e), BASE);
    expect(run.errors).toHaveLength(0);
    const { model, calls } = countingCloud();
    await expect(new CloudRuleProposer(model, 'm').proposeCandidates(BASE, run.errors)).rejects.toMatchObject({ kind: 'INPUT_REJECTED' });
    expect(calls.n).toBe(0);
  });

  it('counts invalid outputs as errors with predicted INVALID_OUTPUT', async () => {
    const bad = diag[2].text;
    const run = await runNanoDiagnostic(diag, fakeExecutor((_r, t, e) => (t === bad ? 'I think it is billing' : e)), BASE);
    expect(run.errors).toHaveLength(1);
    expect(run.errors[0].predicted).toBe('INVALID_OUTPUT');
    expect(run.results[2].evidence.invalid).toBe(true);
    expect(run.evaluation.invalidOutputCount).toBe(1);
  });

  it.each<ExecutionSource>(['IN_CLOUD', 'LOCAL_DETERMINISTIC'])('fails closed when any prediction reports source %s', async (src) => {
    let i = 0;
    const exec: TicketClassifier = {
      classify: async (text) => ({ rawOutput: expectedByText.get(text)!, latencyMs: 1, source: i++ === 7 ? src : 'ON_DEVICE' })
    };
    await expect(runNanoDiagnostic(diag, exec, BASE)).rejects.toMatchObject({ kind: 'SOURCE_MISMATCH' });
  });

  it('fails closed on a partial batch failure: no run is produced', async () => {
    let i = 0;
    const exec: TicketClassifier = {
      classify: async (text) => {
        if (i++ === 8) throw new AiIntegrationError('ON_DEVICE_FAILED', 'session crashed', 'retry');
        return { rawOutput: expectedByText.get(text)!, latencyMs: 1, source: 'ON_DEVICE' };
      }
    };
    await expect(runNanoDiagnostic(diag, exec, BASE)).rejects.toMatchObject({ kind: 'ON_DEVICE_FAILED' });
  });

  it('wraps unexpected executor exceptions as ON_DEVICE_FAILED', async () => {
    const exec: TicketClassifier = { classify: async () => { throw new Error('boom'); } };
    await expect(runNanoDiagnostic(diag, exec, BASE)).rejects.toMatchObject({ kind: 'ON_DEVICE_FAILED' });
  });

  it('lexical-baseline errors (and copies of Nano lists) can never reach the cloud proposer', async () => {
    const lexPreds = await classifyBatch(diag, new LexicalBaselineClassifier(), BASE);
    const lexErrors = diag
      .map((t, i) => ({ ticket: t, predicted: lexPreds[i].parsedCategory ?? ('INVALID_OUTPUT' as const) }))
      .filter((e) => e.predicted !== e.ticket.expectedCategory);
    expect(lexErrors.length).toBeGreaterThan(0);

    const { model, calls } = countingCloud();
    const proposer = new CloudRuleProposer(model, 'm');
    await expect(proposer.proposeCandidates(BASE, lexErrors)).rejects.toMatchObject({ kind: 'INPUT_REJECTED' });

    const wrong = new Set([diag[0].text]);
    const run = await runNanoDiagnostic(diag, fakeExecutor((_r, t, e) => (wrong.has(t) ? wrongFor(e) : e)), BASE);
    await expect(proposer.proposeCandidates(BASE, [...run.errors])).rejects.toMatchObject({ kind: 'INPUT_REJECTED' });
    expect(calls.n).toBe(0);
    // The genuine Nano list is accepted.
    const out = await proposer.proposeCandidates(BASE, run.errors);
    expect(out).toHaveLength(1);
    expect(calls.n).toBe(1);
  });

  it('cloud prompt contains only Nano-misclassified diagnostic tickets (no correct, validation or holdout text)', async () => {
    const wrong = new Set(diag.slice(0, 2).map((t) => t.text));
    const run = await runNanoDiagnostic(diag, fakeExecutor((_r, t, e) => (wrong.has(t) ? wrongFor(e) : e)), BASE);
    const prompt = buildProposalPrompt(BASE, run.errors);
    for (const t of diag.slice(0, 2)) expect(prompt).toContain(t.id);
    for (const t of diag.slice(2)) expect(prompt).not.toContain(t.text);
    for (const t of val) expect(prompt).not.toContain(t.text);
  });
});

describe('P2 — per-ticket Evidence Gate evidence', () => {
  it('records bounded raw output, invalid flag, source and correct improved/regressed/unchanged outcomes', async () => {
    const [a, b, c, d] = val;
    const exec = fakeExecutor((rid, t, e) => {
      if (rid === 'rule-v0') {
        if (t === a.text) return wrongFor(e); // baseline wrong -> candidate right => IMPROVED
        if (t === c.text) return 'x'.repeat(500); // invalid, long raw
        return e;
      }
      if (t === b.text) return wrongFor(e); // baseline right -> candidate wrong => REGRESSED
      if (t === c.text) return wrongFor(e); // wrong both, different predicted => CHANGED_STILL_INCORRECT
      if (t === d.text) return e; // right both => UNCHANGED_CORRECT
      return e;
    });
    const res = await selectCandidateOnValidation(BASE, [{ ...BASE, id: 'c1' }], val, exec);
    const cmp = res.outcomes[0].comparisons;
    expect(cmp).toHaveLength(15);
    const by = (id: string) => cmp.find((x) => x.ticketId === id)!;
    expect(by(a.id).outcome).toBe('IMPROVED');
    expect(by(b.id).outcome).toBe('REGRESSED');
    expect(by(c.id).outcome).toBe('CHANGED_STILL_INCORRECT');
    expect(by(d.id).outcome).toBe('UNCHANGED_CORRECT');
    expect(by(c.id).baseline.invalid).toBe(true);
    expect(by(c.id).baseline.predicted).toBe('INVALID_OUTPUT');
    expect(by(c.id).baseline.rawOutput.length).toBeLessThanOrEqual(MAX_RAW_OUTPUT_CHARS + 1);
    expect(cmp.every((x) => x.baseline.source === 'ON_DEVICE' && x.candidate.source === 'ON_DEVICE')).toBe(true);
    expect(cmp.every((x) => x.expected === expectedByText.get(val.find((v) => v.id === x.ticketId)!.text))).toBe(true);
  });

  it('gate numbers equal an independent recomputation (thresholds and maths unchanged)', async () => {
    const exec = fakeExecutor((rid, t, e) => (rid === 'rule-v0' && t === val[0].text ? wrongFor(e) : e));
    const res = await selectCandidateOnValidation(BASE, [{ ...BASE, id: 'c1' }], val, exec);
    const bp = await classifyBatch(val, exec, BASE);
    const cp = await classifyBatch(val, exec, { ...BASE, id: 'c1' });
    const direct = runEvidenceGate(evaluatePredictions(val, bp), evaluatePredictions(val, cp));
    expect(res.outcomes[0].gate.passed).toBe(direct.passed);
    expect(res.outcomes[0].gate.macroF1Delta).toBe(direct.macroF1Delta);
    expect(res.outcomes[0].gate.accuracyDelta).toBe(direct.accuracyDelta);
    expect(res.outcomes[0].gate.reasons).toEqual(direct.reasons);
  });

  it('zero aggregate deltas can hide different per-ticket predictions, and the evidence shows it', async () => {
    const cat = TICKET_CATEGORIES.find((c) => val.filter((t) => t.expectedCategory === c).length >= 2)!;
    const [A, B] = val.filter((t) => t.expectedCategory === cat);
    const w = wrongFor(cat);
    const exec = fakeExecutor((rid, t, e) => {
      if (rid === 'rule-v0') return t === A.text ? w : e;
      return t === B.text ? w : e;
    });
    const res = await selectCandidateOnValidation(BASE, [{ ...BASE, id: 'c1' }], val, exec);
    const o = res.outcomes[0];
    expect(o.gate.accuracyDelta).toBe(0);
    expect(o.gate.macroF1Delta).toBe(0);
    expect(o.gate.passed).toBe(false);
    expect(o.comparisons.filter((c) => c.outcome === 'IMPROVED').map((c) => c.ticketId)).toEqual([A.id]);
    expect(o.comparisons.filter((c) => c.outcome === 'REGRESSED').map((c) => c.ticketId)).toEqual([B.id]);
  });
});

describe('P2 — JSON export integrity', () => {
  async function sample() {
    const exec = fakeExecutor((rid, t, e) => (rid === 'rule-v0' && t === val[0].text ? wrongFor(e) : e));
    const cand = {
      ...BASE,
      id: 'rule-v0-cloud-1',
      rationale: 'because',
      secret: 'LEAK_ME_NOW',
      provenance: { source: 'IN_CLOUD', model: 'gemini-test', parentRuleId: 'rule-v0', diagnosticTicketIds: ['DIAG-01'], generatedAtIso: 'x', apiKey: 'LEAK_ME_TOO' }
    };
    const sel = await selectCandidateOnValidation(BASE, [cand as RuleSet], val, exec);
    const wrong = new Set([diag[0].text]);
    const run = await runNanoDiagnostic(diag, fakeExecutor((_r, t, e) => (wrong.has(t) ? wrongFor(e) : e)), BASE);
    return { sel, run };
  }

  it('contains candidate ids, cohort fingerprint, metrics and per-ticket evidence consistent with the selection', async () => {
    const { sel, run } = await sample();
    const ex = buildEvidenceExport(sel, run, 'REAL_FIREBASE', () => new Date('2026-11-15T12:00:00Z'));
    const parsed = JSON.parse(serializeEvidenceExport(ex));
    expect(parsed.schemaVersion).toBe('ruleforge.evidence.v1');
    expect(parsed.exportedAtIso).toBe('2026-11-15T12:00:00.000Z');
    expect(parsed.cohort.fingerprint).toBe(sel.baselineEvaluation.cohort.fingerprint);
    expect(parsed.cohort.ticketIds).toEqual(val.map((t) => t.id));
    expect(parsed.candidates.map((c: { rule: { id: string } }) => c.rule.id)).toEqual(['rule-v0-cloud-1']);
    const c0 = parsed.candidates[0];
    expect(c0.tickets).toHaveLength(15);
    expect(c0.metrics.macroF1).toBe(sel.outcomes[0].gate.candidate.macroF1);
    expect(c0.gate.macroF1Delta).toBe(sel.outcomes[0].gate.macroF1Delta);
    const s = c0.changeSummary;
    expect(s.improved + s.regressed + s.unchangedCorrect + s.unchangedIncorrect + s.changedStillIncorrect).toBe(15);
    expect(parsed.diagnostic.errorTicketIds).toEqual([diag[0].id]);
    expect(parsed.diagnostic.source).toBe('ON_DEVICE');
    expect(parsed.split).toBe('validation');
  });

  it('exports an explicit whitelist: no extra fields, credentials, env config or ticket text', async () => {
    process.env.VITE_FIREBASE_API_KEY = 'CANARY_API_KEY_VALUE';
    process.env.VITE_APPCHECK_DEBUG_TOKEN = 'CANARY_DEBUG_TOKEN';
    const { sel, run } = await sample();
    const text = serializeEvidenceExport(buildEvidenceExport(sel, run, 'REAL_FIREBASE'));
    for (const bad of ['LEAK_ME_NOW', 'LEAK_ME_TOO', 'CANARY_API_KEY_VALUE', 'CANARY_DEBUG_TOKEN', 'apiKey', 'VITE_', 'secret']) {
      expect(text).not.toContain(bad);
    }
    for (const t of val) expect(text).not.toContain(t.text);
    delete process.env.VITE_FIREBASE_API_KEY;
    delete process.env.VITE_APPCHECK_DEBUG_TOKEN;
  });

  it('works without a diagnostic run (diagnostic: null)', async () => {
    const { sel } = await sample();
    expect(buildEvidenceExport(sel, null, 'REAL_FIREBASE').diagnostic).toBeNull();
  });
});
