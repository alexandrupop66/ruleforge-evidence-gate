import { describe, expect, it } from 'vitest';
import {
  assertNoHoldoutContamination,
  DatasetIntegrityError,
  getDatasetSplitCounts,
  getDiagnosticTickets,
  getHoldoutTickets,
  getValidationTickets,
  validateDataset
} from '../src/core/dataset';
import {
  evaluatePredictions,
  parseCategoryOutput,
  runEvidenceGate
} from '../src/core/evidenceGate';
import {
  ClassificationPrediction,
  SupportTicket,
  TicketCategory
} from '../src/core/types';

function makePredictions(
  tickets: readonly SupportTicket[],
  mapper: (ticket: SupportTicket, index: number) => string
): ClassificationPrediction[] {
  return tickets.map((t, idx) => {
    const rawOutput = mapper(t, idx);
    return {
      ticketId: t.id,
      rawOutput,
      parsedCategory: parseCategoryOutput(rawOutput),
      latencyMs: 1,
      source: 'LOCAL_DETERMINISTIC'
    };
  });
}

describe('Dataset Split Integrity & Holdout Isolation', () => {
  it('verifies exact 15 / 15 / 30 split counts and balanced categories', () => {
    const counts = getDatasetSplitCounts();
    expect(counts).toEqual({
      diagnostic: 15,
      validation: 15,
      holdout: 30,
      total: 60
    });

    const diagIds = new Set(getDiagnosticTickets().map((t) => t.id));
    const valIds = new Set(getValidationTickets().map((t) => t.id));
    const holdIds = new Set(getHoldoutTickets().map((t) => t.id));

    for (const id of holdIds) {
      expect(diagIds.has(id)).toBe(false);
      expect(valIds.has(id)).toBe(false);
    }
  });

  it('rejects holdout tickets passed into rule-generation or candidate-selection', () => {
    const diag = getDiagnosticTickets();
    const val = getValidationTickets();
    const hold = getHoldoutTickets();

    expect(() => assertNoHoldoutContamination(diag, 'rule-generation')).not.toThrow();
    expect(() => assertNoHoldoutContamination(val, 'candidate-selection')).not.toThrow();

    expect(() =>
      assertNoHoldoutContamination([diag[0], hold[0]], 'rule-generation')
    ).toThrowError(DatasetIntegrityError);

    expect(() =>
      assertNoHoldoutContamination([val[0], hold[0]], 'candidate-selection')
    ).toThrowError(DatasetIntegrityError);

    expect(() =>
      assertNoHoldoutContamination(val, 'rule-generation')
    ).toThrowError(DatasetIntegrityError);
  });

  it('rejects duplicate IDs or malformed categories during dataset validation', () => {
    expect(() =>
      validateDataset([
        {
          id: 'DUP-1',
          split: 'diagnostic',
          text: 'A valid length ticket text for testing duplicate IDs.',
          expectedCategory: 'BILLING_DISPUTE'
        },
        {
          id: 'DUP-1',
          split: 'diagnostic',
          text: 'Another valid length ticket text for testing duplicate IDs.',
          expectedCategory: 'TECHNICAL_OUTAGE'
        }
      ])
    ).toThrowError(DatasetIntegrityError);
  });
});

describe('Output Parser & Invalid Output Detection', () => {
  it('parses exact enum labels and valid JSON wrappers', () => {
    expect(parseCategoryOutput('BILLING_DISPUTE')).toBe('BILLING_DISPUTE');
    expect(parseCategoryOutput('  "TECHNICAL_OUTAGE" \n')).toBe('TECHNICAL_OUTAGE');
    expect(parseCategoryOutput('{"category":"ACCOUNT_RECOVERY"}')).toBe('ACCOUNT_RECOVERY');
    expect(parseCategoryOutput('{"label": "SUBSCRIPTION_CANCELLATION"}')).toBe(
      'SUBSCRIPTION_CANCELLATION'
    );
  });

  it('flags conversational filler, unknown labels, conflicting keys, and empty strings as null (invalid)', () => {
    expect(parseCategoryOutput('')).toBeNull();
    expect(parseCategoryOutput('   ')).toBeNull();
    expect(parseCategoryOutput('I think this is BILLING_DISPUTE')).toBeNull();
    expect(parseCategoryOutput('{"category":"UNKNOWN_LABEL"}')).toBeNull();
    expect(
      parseCategoryOutput('{"category":"BILLING_DISPUTE","label":"TECHNICAL_OUTAGE"}')
    ).toBeNull();
    expect(parseCategoryOutput('{malformed json')).toBeNull();
  });
});

describe('parseCategoryOutput strict schema (regression)', () => {
  it('rejects JSON with unexpected extra fields', () => {
    expect(parseCategoryOutput('{"category":"BILLING_DISPUTE","confidence":0.9}')).toBeNull();
    expect(parseCategoryOutput('{"label":"BILLING_DISPUTE","reason":"x"}')).toBeNull();
    expect(
      parseCategoryOutput('{"category":"BILLING_DISPUTE","label":"BILLING_DISPUTE","extra":1}')
    ).toBeNull();
    expect(parseCategoryOutput('{"label":"BILLING_DISPUTE","__proto__x":true}')).toBeNull();
  });

  it('rejects empty objects, wrong-typed values, arrays and unrelated keys', () => {
    expect(parseCategoryOutput('{}')).toBeNull();
    expect(parseCategoryOutput('{"category":null}')).toBeNull();
    expect(parseCategoryOutput('{"category":["BILLING_DISPUTE"]}')).toBeNull();
    expect(parseCategoryOutput('{"Category":"BILLING_DISPUTE"}')).toBeNull();
    expect(parseCategoryOutput('["BILLING_DISPUTE"]')).toBeNull();
  });

  it('still accepts the valid shapes', () => {
    expect(parseCategoryOutput('{"category":"BILLING_DISPUTE"}')).toBe('BILLING_DISPUTE');
    expect(parseCategoryOutput('{"label":"TECHNICAL_OUTAGE"}')).toBe('TECHNICAL_OUTAGE');
    expect(
      parseCategoryOutput('{"category":"ACCOUNT_RECOVERY","label":"ACCOUNT_RECOVERY"}')
    ).toBe('ACCOUNT_RECOVERY');
  });
});

describe('Deterministic Evaluator & Evidence Gate (Positive, Negative, Boundary)', () => {
  const diagTickets = getDiagnosticTickets();

  it('POSITIVE: computes 1.0 accuracy and 1.0 macro-F1 on a perfect prediction set and passes gate over a weaker baseline', () => {
    const baselinePreds = makePredictions(diagTickets, (t, idx) =>
      idx % 3 === 0 ? 'TECHNICAL_OUTAGE' : t.expectedCategory
    );
    const perfectPreds = makePredictions(diagTickets, (t) => t.expectedCategory);

    const baseSummary = evaluatePredictions(diagTickets, baselinePreds);
    const candSummary = evaluatePredictions(diagTickets, perfectPreds);

    expect(candSummary.accuracy).toBe(1);
    expect(candSummary.macroF1).toBe(1);
    expect(candSummary.invalidOutputCount).toBe(0);

    const gate = runEvidenceGate(baseSummary, candSummary);
    expect(gate.passed).toBe(true);
    expect(gate.macroF1Delta).toBeGreaterThan(0);
    expect(gate.accuracyDelta).toBeGreaterThan(0);
  });

  it('NEGATIVE (Invalid Outputs): fails the Evidence Gate when candidate produces any invalid/unparseable output', () => {
    const basePreds = makePredictions(diagTickets, (t, idx) =>
      idx < 4 ? 'BILLING_DISPUTE' : t.expectedCategory
    );
    const candWithInvalid = makePredictions(diagTickets, (t, idx) =>
      idx === 0 ? 'Sorry, I cannot classify this ticket.' : t.expectedCategory
    );

    const baseSummary = evaluatePredictions(diagTickets, basePreds);
    const candSummary = evaluatePredictions(diagTickets, candWithInvalid);

    expect(candSummary.invalidOutputCount).toBe(1);
    expect(candSummary.invalidOutputRate).toBeCloseTo(1 / 15, 5);

    const gate = runEvidenceGate(baseSummary, candSummary);
    expect(gate.passed).toBe(false);
    expect(gate.reasons.some((r) => r.includes('Invalid output rate'))).toBe(true);
  });

  it('NEGATIVE (Per-Class Regression): fails gate if overall accuracy rises but one category suffers an F1 drop', () => {
    const customTickets: SupportTicket[] = [
      { id: 'T1', split: 'validation', text: 'Ticket one text with valid length here.', expectedCategory: 'BILLING_DISPUTE' },
      { id: 'T2', split: 'validation', text: 'Ticket two text with valid length here.', expectedCategory: 'BILLING_DISPUTE' },
      { id: 'T3', split: 'validation', text: 'Ticket three text with valid length here.', expectedCategory: 'SUBSCRIPTION_CANCELLATION' },
      { id: 'T4', split: 'validation', text: 'Ticket four text with valid length here.', expectedCategory: 'SUBSCRIPTION_CANCELLATION' },
      { id: 'T5', split: 'validation', text: 'Ticket five text with valid length here.', expectedCategory: 'TECHNICAL_OUTAGE' },
      { id: 'T6', split: 'validation', text: 'Ticket six text with valid length here.', expectedCategory: 'ACCOUNT_RECOVERY' }
    ];

    const baseMap: Record<string, TicketCategory> = {
      T1: 'SUBSCRIPTION_CANCELLATION',
      T2: 'BILLING_DISPUTE',
      T3: 'BILLING_DISPUTE',
      T4: 'SUBSCRIPTION_CANCELLATION',
      T5: 'TECHNICAL_OUTAGE',
      T6: 'ACCOUNT_RECOVERY'
    };
    const candMap: Record<string, TicketCategory> = {
      T1: 'BILLING_DISPUTE',
      T2: 'BILLING_DISPUTE',
      T3: 'SUBSCRIPTION_CANCELLATION',
      T4: 'SUBSCRIPTION_CANCELLATION',
      T5: 'TECHNICAL_OUTAGE',
      T6: 'TECHNICAL_OUTAGE'
    };

    const baseSummary = evaluatePredictions(
      customTickets,
      makePredictions(customTickets, (t) => baseMap[t.id])
    );
    const candSummary = evaluatePredictions(
      customTickets,
      makePredictions(customTickets, (t) => candMap[t.id])
    );

    expect(candSummary.accuracy).toBeGreaterThan(baseSummary.accuracy);
    const gate = runEvidenceGate(baseSummary, candSummary);
    expect(gate.passed).toBe(false);
    expect(
      gate.reasons.some((r) => r.includes('Per-class F1 regression on ACCOUNT_RECOVERY'))
    ).toBe(true);
  });

  it('BOUNDARY (Zero Delta / Tie): rejects a candidate that merely matches baseline Macro-F1 with zero improvement', () => {
    const perfectPreds = makePredictions(diagTickets, (t) => t.expectedCategory);
    const baseSummary = evaluatePredictions(diagTickets, perfectPreds);
    const candSummary = evaluatePredictions(diagTickets, perfectPreds);

    const gate = runEvidenceGate(baseSummary, candSummary);
    expect(gate.macroF1Delta).toBe(0);
    expect(gate.passed).toBe(false);
    expect(gate.reasons.some((r) => r.includes('Macro-F1 delta'))).toBe(true);
  });

  it('BOUNDARY (Missing or Duplicate Predictions): throws deterministic errors', () => {
    const preds = makePredictions(diagTickets, (t) => t.expectedCategory);
    expect(() => evaluatePredictions(diagTickets, preds.slice(1))).toThrowError(
      /Missing prediction/
    );
    expect(() => evaluatePredictions(diagTickets, [...preds, preds[0]])).toThrowError(
      /Duplicate prediction/
    );
  });
});

describe('Stage 1 Targeted Repair — Adversarial Regression Suite', () => {
  const diagTickets = getDiagnosticTickets();
  const valTickets = getValidationTickets();
  const holdTickets = getHoldoutTickets();

  it('REGRESSION #1: rejects predictions where parsedCategory contradicts invalid or different rawOutput', () => {
    // Case A: rawOutput is invalid garbage, but caller spoofed parsedCategory with the correct label
    const spoofedValidOverGarbage = makePredictions(diagTickets, (t) => t.expectedCategory);
    spoofedValidOverGarbage[0] = {
      ticketId: diagTickets[0].id,
      rawOutput: 'HALLUCINATED_INVALID_RESPONSE',
      parsedCategory: diagTickets[0].expectedCategory,
      latencyMs: 1,
      source: 'LOCAL_DETERMINISTIC'
    };

    expect(() => evaluatePredictions(diagTickets, spoofedValidOverGarbage)).toThrowError(
      /Inconsistent prediction for ticketId DIAG-01/
    );

    // Case B: rawOutput is a valid category, but parsedCategory claims a different valid category
    const contradictoryValidCategories = makePredictions(diagTickets, (t) => t.expectedCategory);
    contradictoryValidCategories[1] = {
      ticketId: diagTickets[1].id,
      rawOutput: 'TECHNICAL_OUTAGE',
      parsedCategory: 'BILLING_DISPUTE',
      latencyMs: 1,
      source: 'LOCAL_DETERMINISTIC'
    };

    expect(() => evaluatePredictions(diagTickets, contradictoryValidCategories)).toThrowError(
      /Inconsistent prediction for ticketId DIAG-02/
    );

    // Case C: when parsedCategory is omitted (undefined), rawOutput is parsed authoritatively
    const omittedParsedCategory: ClassificationPrediction[] = diagTickets.map((t) => ({
      ticketId: t.id,
      rawOutput: t.expectedCategory,
      latencyMs: 1,
      source: 'LOCAL_DETERMINISTIC'
    }));
    const summary = evaluatePredictions(diagTickets, omittedParsedCategory);
    expect(summary.accuracy).toBe(1);
  });

  it('REGRESSION #2: rejects predictions containing unexpected ticket IDs outside the evaluated dataset', () => {
    const validPreds = makePredictions(diagTickets, (t) => t.expectedCategory);
    const predsWithExtraneousId: ClassificationPrediction[] = [
      ...validPreds,
      {
        ticketId: 'HOLD-01', // Outside diagnostic split
        rawOutput: 'BILLING_DISPUTE',
        parsedCategory: 'BILLING_DISPUTE',
        latencyMs: 1,
        source: 'LOCAL_DETERMINISTIC'
      }
    ];

    expect(() => evaluatePredictions(diagTickets, predsWithExtraneousId)).toThrowError(
      /Unexpected prediction for ticketId outside evaluated dataset: HOLD-01/
    );
  });

  it('REGRESSION #3: runEvidenceGate rejects evaluations from different cohorts even when ticket counts match', () => {
    // Diagnostic (15 tickets) vs Validation (15 tickets) — identical totalTickets count (15)
    const diagBaseline = evaluatePredictions(
      diagTickets,
      makePredictions(diagTickets, (t, idx) =>
        idx % 2 === 0 ? 'TECHNICAL_OUTAGE' : t.expectedCategory
      )
    );
    const valCandidate = evaluatePredictions(
      valTickets,
      makePredictions(valTickets, (t) => t.expectedCategory)
    );

    expect(diagBaseline.totalTickets).toBe(15);
    expect(valCandidate.totalTickets).toBe(15);

    expect(() => runEvidenceGate(diagBaseline, valCandidate)).toThrowError(
      /mismatch/i
    );

    // Same count (15) from Holdout slice (first 15 holdout tickets) vs Diagnostic (15 tickets)
    const holdSlice = holdTickets.slice(0, 15);
    const holdSliceCandidate = evaluatePredictions(
      holdSlice,
      makePredictions(holdSlice, (t) => t.expectedCategory)
    );
    expect(() => runEvidenceGate(diagBaseline, holdSliceCandidate)).toThrowError(
      /mismatch/i
    );

    // Same ticket IDs & split, but mutated ground-truth expectedCategory or text in one cohort
    const mutatedDiag: SupportTicket[] = diagTickets.map((t, idx) =>
      idx === 0 ? { ...t, expectedCategory: 'ACCOUNT_RECOVERY' } : t
    );
    const mutatedCandidate = evaluatePredictions(
      mutatedDiag,
      makePredictions(mutatedDiag, (t) => t.expectedCategory)
    );
    expect(() => runEvidenceGate(diagBaseline, mutatedCandidate)).toThrowError(
      /Dataset provenance fingerprint mismatch/
    );
  });
});
