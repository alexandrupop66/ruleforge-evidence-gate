import { describe, expect, it } from 'vitest';
import { CloudRuleProposer, type GenerativeModelLike } from '../src/ai/cloudProposer';
import { isNanoDiagnosticErrorList, runNanoDiagnostic } from '../src/ai/diagnostic';
import { selectCandidateOnValidation } from '../src/ai/selection';
import { getDiagnosticTickets, getValidationTickets } from '../src/core/dataset';
import type { DiagnosticTicket, TicketCategory, TicketClassifier, ValidationTicket } from '../src/core/types';
import { TICKET_CATEGORIES } from '../src/core/types';
import {
  assessValidationRepeats, BENCHMARK_ID, DIAGNOSTIC_IDS,
  FROZEN_BASELINE_RULE, loadFrozenBenchmark, parseFrozenBenchmark, VALIDATION_IDS
} from '../src/experiments/independentBenchmark';

const all = [...DIAGNOSTIC_IDS, ...VALIDATION_IDS];
const labels = new Map<string, TicketCategory>(
  all.map((id, i) => [id, TICKET_CATEGORIES[Math.floor((i % 15) / 4) % TICKET_CATEGORIES.length]])
);
const textFor = (id: string) => 'Synthetic independent ticket ' + id + ' with a distinct customer request and deterministic label.';
const fixture = () => ({
  schemaVersion: 'ruleforge.independent_benchmark.v1',
  benchmarkId: BENCHMARK_ID,
  status: 'PROPOSED_FOR_PRE_INFERENCE_REVIEW',
  isExistingRuleForgeDataset: false,
  holdoutIncluded: false,
  tickets: all.map((id) => ({
    id, split: id.startsWith('RF-ID') ? 'diagnostic' : 'validation',
    text: textFor(id), expectedCategory: labels.get(id),
    challengeType: 'never_sent_to_cloud'
  }))
});

const parsed = parseFrozenBenchmark(fixture());
const correctForText = new Map([...parsed.diagnostic, ...parsed.validation].map((t) => [t.text, t.expectedCategory]));
const wrong = (x: TicketCategory) => TICKET_CATEGORIES.find((y) => y !== x)!;

function fake(
  answer: (ruleId: string, ticketText: string, expected: TicketCategory) => string,
  source: 'ON_DEVICE' | 'IN_CLOUD' = 'ON_DEVICE'
): TicketClassifier {
  return { classify: async (t, r) => ({
    rawOutput: answer(r.id, t, correctForText.get(t)!),
    latencyMs: 1, source
  }) };
}

describe('Isolated independent benchmark V1', () => {
  it('accepts exactly the frozen independent IDs, labels and splits; ignores challengeType', () => {
    expect(parsed.diagnostic.map((t) => t.id)).toEqual(DIAGNOSTIC_IDS);
    expect(parsed.validation.map((t) => t.id)).toEqual(VALIDATION_IDS);
    expect((parsed.diagnostic[0] as unknown as Record<string, unknown>).challengeType).toBeUndefined();
    expect(parsed.diagnostic[0].text).toBe(textFor('RF-ID01'));
  });

  it('rejects original RuleForge IDs, any holdout, duplicates, or changed splits before inference', () => {
    for (const mutate of [
      (x: ReturnType<typeof fixture>) => { x.tickets[0].id = 'DIAG-01'; },
      (x: ReturnType<typeof fixture>) => { x.holdoutIncluded = true; },
      (x: ReturnType<typeof fixture>) => { x.tickets[1].id = 'RF-ID01'; },
      (x: ReturnType<typeof fixture>) => { x.tickets[1].split = 'holdout'; },
      (x: ReturnType<typeof fixture>) => { x.tickets[1].expectedCategory = 'BAD' as TicketCategory; }
    ]) {
      const input = fixture();
      mutate(input);
      expect(() => parseFrozenBenchmark(input)).toThrow(/BENCHMARK_REJECTED/);
    }
  });

  it('rejects a different benchmark file byte-for-byte before attempting a model call', async () => {
    const f = new File([JSON.stringify(fixture())], 'benchmark_tickets_v1.json', { type: 'application/json' });
    await expect(loadFrozenBenchmark(f)).rejects.toThrow(/SHA-256/);
  });

  it('original 15-ticket diagnostic and validation work with default cohort argument unchanged', async () => {
    const original = getDiagnosticTickets();
    const origVal = getValidationTickets();
    const originalExec: TicketClassifier = { classify: async (_t, _r) =>
      ({ rawOutput: 'BILLING_DISPUTE', latencyMs: 1, source: 'ON_DEVICE' }) };
    const run = await runNanoDiagnostic(original, originalExec, FROZEN_BASELINE_RULE);
    expect(run.ticketCount).toBe(15);
    const result = await selectCandidateOnValidation(FROZEN_BASELINE_RULE, [{...FROZEN_BASELINE_RULE, id: 'c1'}], origVal, originalExec);
    expect(result.outcomes).toHaveLength(1);
  });

  it('requires full independent cohort and genuine ON_DEVICE source; a manually copied error list is rejected by cloud', async () => {
    let calls = 0;
    const executor = fake((_r, t, e) => t === textFor('RF-ID01') ? wrong(e) : e);
    await expect(runNanoDiagnostic(parsed.diagnostic.slice(1), executor, FROZEN_BASELINE_RULE, () => new Date(), DIAGNOSTIC_IDS)).rejects.toMatchObject({ kind: 'INPUT_REJECTED' });
    const sourceWrong = fake((_r, _t, e) => e, 'IN_CLOUD');
    await expect(runNanoDiagnostic(parsed.diagnostic, sourceWrong, FROZEN_BASELINE_RULE, () => new Date(), DIAGNOSTIC_IDS)).rejects.toMatchObject({ kind: 'SOURCE_MISMATCH' });

    const result = await runNanoDiagnostic(parsed.diagnostic, executor, FROZEN_BASELINE_RULE, () => new Date(), DIAGNOSTIC_IDS);
    expect(result.errors.map((e) => e.ticket.id)).toEqual(['RF-ID01']);
    expect(isNanoDiagnosticErrorList(result.errors)).toBe(true);
    const prompts: string[] = [];
    const model: GenerativeModelLike = {
      generateContent: async (prompt) => {
        calls++; prompts.push(prompt);
        return { response: { inferenceSource: 'in_cloud', text: () =>
          JSON.stringify({ candidates: [{ systemInstruction: 'Updated instruction for edge cases.', rationale: 'Correct the diagnostic issue.' }] })
        }};
      }
    };
    const cloud = new CloudRuleProposer(model, 'fake-cloud-test-only');
    await expect(cloud.proposeCandidates(FROZEN_BASELINE_RULE, [...result.errors])).rejects.toMatchObject({ kind: 'INPUT_REJECTED' });
    expect(calls).toBe(0);
    const candidates = await cloud.proposeCandidates(FROZEN_BASELINE_RULE, result.errors);
    expect(candidates).toHaveLength(1);
    expect(calls).toBe(1);
    expect(prompts[0]).toContain(textFor('RF-ID01'));
    expect(prompts[0]).not.toContain(textFor('RF-ID02'));
    expect(prompts[0]).not.toContain(textFor('RF-IV01'));
    expect(prompts[0]).not.toContain('never_sent_to_cloud');
  });

  it('evaluates same independent validation cohort twice with original gate and assesses stable two-ticket gain', async () => {
    const v = parsed.validation;
    const selected = [{ ...FROZEN_BASELINE_RULE, id: 'candidate-1', systemInstruction: 'Candidate independently proposed.' }];
    const exec = fake((id, t, e) =>
      id === 'rule-v0' && [v[0].text, v[1].text].includes(t) ? wrong(e) : e
    );
    const run1 = await selectCandidateOnValidation(FROZEN_BASELINE_RULE, selected, v, exec, VALIDATION_IDS);
    const run2 = await selectCandidateOnValidation(FROZEN_BASELINE_RULE, selected, v, exec, VALIDATION_IDS);
    const verdict = assessValidationRepeats(run1, run2);
    expect(verdict.baselineFlipCount).toBe(0);
    expect(verdict.candidateVerdicts[0].netGainFirst).toBe(2);
    expect(verdict.candidateVerdicts[0].netGainSecond).toBe(2);
    expect(verdict.candidateVerdicts[0].stableImprovement).toBe(true);
    expect(verdict.anyStableImprovement).toBe(true);
  });

  it('does not mistake one correction or a volatile first-run baseline for reproducible improvement', async () => {
    const v = parsed.validation;
    const cand = [{ ...FROZEN_BASELINE_RULE, id: 'candidate-1' }];
    const executor = fake((id, t, e) => id === 'rule-v0' && t === v[0].text ? wrong(e) : e);
    const a = await selectCandidateOnValidation(FROZEN_BASELINE_RULE, cand, v, executor, VALIDATION_IDS);
    const b = await selectCandidateOnValidation(FROZEN_BASELINE_RULE, cand, v, executor, VALIDATION_IDS);
    expect(assessValidationRepeats(a, b).anyStableImprovement).toBe(false);
  });
});
