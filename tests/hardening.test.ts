import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { runNanoDiagnostic } from '../src/ai/diagnostic';
import { buildDiagnosticExport, buildEvidenceExport, serializeEvidenceExport } from '../src/ai/evidenceExport';
import { assertOnDeviceBatch, selectCandidateOnValidation } from '../src/ai/selection';
import { getDiagnosticTickets, getValidationTickets } from '../src/core/dataset';
import { DEFAULT_GATE_POLICY } from '../src/core/evidenceGate';
import type { ClassificationPrediction, ExecutionSource, RuleSet, TicketCategory, TicketClassifier } from '../src/core/types';
import { TICKET_CATEGORIES } from '../src/core/types';

const BASE: RuleSet = { id: 'rule-v0', version: '0', systemInstruction: 'Classify the ticket.', createdAtIso: '2026-11-15T00:00:00.000Z' };
const CAND: RuleSet = { ...BASE, id: 'c1', systemInstruction: 'Candidate instruction.' };
const diag = getDiagnosticTickets();
const val = getValidationTickets();
const expectedByText = new Map<string, TicketCategory>([...diag, ...val].map((t) => [t.text, t.expectedCategory]));
const wrongFor = (c: TicketCategory): TicketCategory => TICKET_CATEGORIES.find((x) => x !== c)!;

/** source(ruleId, index) lets a test inject a wrong source for one rule / one ticket. */
function exec(
  source: (ruleId: string, i: number) => ExecutionSource | undefined = () => 'ON_DEVICE',
  answer: (ruleId: string, text: string, e: TicketCategory) => string = (_r, _t, e) => e
): TicketClassifier {
  const counters = new Map<string, number>();
  return {
    classify: async (text, rule) => {
      const i = counters.get(rule.id) ?? 0;
      counters.set(rule.id, i + 1);
      return { rawOutput: answer(rule.id, text, expectedByText.get(text)!), latencyMs: 1, source: source(rule.id, i) as ExecutionSource };
    }
  };
}

describe('Task 1A — Evidence Gate accepts ONLY complete ON_DEVICE batches', () => {
  it.each<[string, (r: string, i: number) => ExecutionSource | undefined]>([
    ['IN_CLOUD baseline batch', (r) => (r === 'rule-v0' ? 'IN_CLOUD' : 'ON_DEVICE')],
    ['IN_CLOUD candidate batch', (r) => (r === 'c1' ? 'IN_CLOUD' : 'ON_DEVICE')],
    ['LOCAL_DETERMINISTIC candidate batch', (r) => (r === 'c1' ? 'LOCAL_DETERMINISTIC' : 'ON_DEVICE')],
    ['missing source', (r, i) => (r === 'c1' && i === 3 ? undefined : 'ON_DEVICE')],
    ['mixed-source baseline batch (one cloud fallback)', (r, i) => (r === 'rule-v0' && i === 9 ? 'IN_CLOUD' : 'ON_DEVICE')]
  ])('rejects %s with SOURCE_MISMATCH', async (_n, src) => {
    await expect(selectCandidateOnValidation(BASE, [CAND], val, exec(src))).rejects.toMatchObject({ kind: 'SOURCE_MISMATCH' });
  });

  it('rejects an incomplete validation cohort (subset or duplicate) before any inference', async () => {
    let calls = 0;
    const counting: TicketClassifier = { classify: async () => { calls++; return { rawOutput: 'BILLING_DISPUTE', latencyMs: 1, source: 'ON_DEVICE' }; } };
    await expect(selectCandidateOnValidation(BASE, [CAND], val.slice(0, 14), counting)).rejects.toMatchObject({ kind: 'INPUT_REJECTED' });
    await expect(selectCandidateOnValidation(BASE, [CAND], [...val.slice(0, 14), val[0]], counting)).rejects.toMatchObject({ kind: 'INPUT_REJECTED' });
    expect(calls).toBe(0);
  });

  it('rejects zero candidates', async () => {
    await expect(selectCandidateOnValidation(BASE, [], val, exec())).rejects.toMatchObject({ kind: 'INPUT_REJECTED' });
  });

  it('assertOnDeviceBatch rejects incomplete and out-of-order batches', () => {
    const p = (ticketId: string): ClassificationPrediction => ({ ticketId, rawOutput: 'BILLING_DISPUTE', latencyMs: 1, source: 'ON_DEVICE' });
    expect(() => assertOnDeviceBatch([{ id: 'A' }, { id: 'B' }], [p('A')])).toThrowError(/Incomplete evaluation/);
    expect(() => assertOnDeviceBatch([{ id: 'A' }, { id: 'B' }], [p('B'), p('A')])).toThrowError(/order mismatch/);
    expect(() => assertOnDeviceBatch([{ id: 'A' }], [p('A')])).not.toThrow();
  });

  it('accepts a complete all-ON_DEVICE run and leaves gate thresholds unchanged', async () => {
    const res = await selectCandidateOnValidation(BASE, [CAND], val, exec());
    expect(res.outcomes).toHaveLength(1);
    expect(DEFAULT_GATE_POLICY).toEqual({ minMacroF1Delta: 0.000001, minAccuracyDelta: 0, maxInvalidOutputRate: 0, maxPerClassF1Drop: 0 });
  });

  it('diagnostic run also rejects an incomplete diagnostic cohort', async () => {
    await expect(runNanoDiagnostic(diag.slice(0, 14), exec(), BASE)).rejects.toMatchObject({ kind: 'INPUT_REJECTED' });
  });

  it.each([1, 15])('diagnostic run with %i error(s) lists exactly those tickets', async (k) => {
    const wrong = new Set(diag.slice(0, k).map((t) => t.text));
    const run = await runNanoDiagnostic(diag, exec(undefined, (_r, t, e) => (wrong.has(t) ? wrongFor(e) : e)), BASE);
    expect(run.errors.map((e) => e.ticket.id)).toEqual(diag.slice(0, k).map((t) => t.id));
  });
});

describe('Build secrecy — App Check debug token must not be inlined into production builds', () => {
  it('no source file references import.meta.env as a whole object; the debug token is read only under DEV', () => {
    const files: string[] = [];
    const walk = (d: string) => {
      for (const e of readdirSync(d, { withFileTypes: true })) {
        const p = join(d, e.name);
        if (e.isDirectory()) walk(p);
        else if (p.endsWith('.ts')) files.push(p);
      }
    };
    walk('src');
    for (const f of files) {
      const code = readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
      // `import.meta.env` must always be followed by `.KEY` (Vite then inlines only that key).
      expect(code, f).not.toMatch(/import\.meta\.env(?!\.[A-Z_])/);
      for (const m of code.matchAll(/import\.meta\.env\.VITE_APPCHECK_DEBUG_TOKEN/g)) {
        expect(code.slice(Math.max(0, m.index! - 40), m.index), `${f}: debug token outside DEV guard`).toMatch(/import\.meta\.env\.DEV \? \(?$/);
      }
    }
  });
});

describe('Task 1B — diagnostic-only export', () => {
  const NOW = () => new Date('2026-11-16T09:00:00Z');

  it('exports a zero-error run without candidates or a validation run', async () => {
    const run = await runNanoDiagnostic(diag, exec(), BASE);
    const ex = JSON.parse(serializeEvidenceExport(buildDiagnosticExport(run, 'REAL_FIREBASE', NOW)));
    expect(ex.schemaVersion).toBe('ruleforge.diagnostic.v1');
    expect(ex.runMode).toBe('REAL_FIREBASE');
    expect(ex.split).toBe('diagnostic');
    expect(ex.source).toBe('ON_DEVICE');
    expect(ex.baselineRuleId).toBe('rule-v0');
    expect(ex.cohort.fingerprint).toBe(run.evaluation.cohort.fingerprint);
    expect(ex.cohort.ticketIds).toEqual(diag.map((t) => t.id));
    expect(ex.correctionNeeded).toBe(false);
    expect(ex.errorTicketIds).toEqual([]);
    expect(ex.metrics.accuracy).toBe(1);
    expect(ex.tickets).toHaveLength(15);
    expect(ex.tickets.every((t: { prediction: { source: string } }) => t.prediction.source === 'ON_DEVICE')).toBe(true);
  });

  it('records errors and invalid outputs per ticket', async () => {
    const bad = diag[4].text;
    const wrong = diag[1].text;
    const run = await runNanoDiagnostic(diag, exec(undefined, (_r, t, e) => (t === bad ? 'not a label' : t === wrong ? wrongFor(e) : e)), BASE);
    const ex = buildDiagnosticExport(run, 'SIMULATION_HARNESS', NOW);
    expect(ex.runMode).toBe('SIMULATION_HARNESS');
    expect(ex.correctionNeeded).toBe(true);
    expect(ex.errorTicketIds).toEqual([diag[1].id, diag[4].id]);
    expect(ex.tickets[4].prediction).toEqual({ predicted: 'INVALID_OUTPUT', invalid: true, source: 'ON_DEVICE', rawOutput: 'not a label' });
    expect(ex.metrics.invalidOutputCount).toBe(1);
  });

  it('uses an exact field whitelist with no ticket text, config or tokens', async () => {
    process.env.VITE_FIREBASE_API_KEY = 'CANARY_KEY';
    process.env.VITE_APPCHECK_DEBUG_TOKEN = 'CANARY_TOKEN';
    const run = await runNanoDiagnostic(diag, exec(), BASE);
    const ex = buildDiagnosticExport(run, 'REAL_FIREBASE', NOW);
    expect(Object.keys(ex).sort()).toEqual(
      ['baselineRuleId', 'cohort', 'completedAtIso', 'correctionNeeded', 'errorTicketIds', 'exportedAtIso', 'metrics', 'runMode', 'schemaVersion', 'source', 'split', 'tickets'].sort()
    );
    expect(Object.keys(ex.tickets[0]).sort()).toEqual(['correct', 'expected', 'prediction', 'ticketId']);
    expect(Object.keys(ex.tickets[0].prediction).sort()).toEqual(['invalid', 'predicted', 'rawOutput', 'source']);
    const text = serializeEvidenceExport(ex);
    for (const bad of ['CANARY_KEY', 'CANARY_TOKEN', 'VITE_', 'apiKey', 'systemInstruction']) expect(text).not.toContain(bad);
    for (const t of [...diag, ...val]) expect(text).not.toContain(t.text);
    delete process.env.VITE_FIREBASE_API_KEY;
    delete process.env.VITE_APPCHECK_DEBUG_TOKEN;
  });

  it('validation export keeps its format and adds only runMode at the top level', async () => {
    const sel = await selectCandidateOnValidation(BASE, [CAND], val, exec());
    const ex = buildEvidenceExport(sel, null, 'REAL_FIREBASE', NOW);
    expect(Object.keys(ex).sort()).toEqual(
      ['baseline', 'candidates', 'cohort', 'diagnostic', 'exportedAtIso', 'runMode', 'schemaVersion', 'selectedCandidateId', 'split'].sort()
    );
    expect(ex.schemaVersion).toBe('ruleforge.evidence.v1');
  });
});
