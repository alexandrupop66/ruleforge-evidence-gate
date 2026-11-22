import { classifyBatch } from '../core/baselineClassifier';
import { assertNoHoldoutContamination, getValidationTickets } from '../core/dataset';
import { evaluatePredictions, runEvidenceGate } from '../core/evidenceGate';
import type {
  ClassificationPrediction,
  EvaluationSummary,
  ExecutionSource,
  GateComparisonResult,
  RuleSet,
  TicketCategory,
  TicketClassifier,
  ValidationTicket
} from '../core/types';
import { AiIntegrationError } from './errors';

export const MAX_RAW_OUTPUT_CHARS = 200;

export type PredictionLabel = TicketCategory | 'INVALID_OUTPUT';

/** Auditable record of one prediction. rawOutput is bounded. */
export interface PredictionEvidence {
  readonly predicted: PredictionLabel;
  readonly invalid: boolean;
  readonly source: ExecutionSource;
  readonly rawOutput: string;
}

export type ComparisonOutcome =
  | 'IMPROVED'
  | 'REGRESSED'
  | 'UNCHANGED_CORRECT'
  | 'UNCHANGED_INCORRECT'
  | 'CHANGED_STILL_INCORRECT';

export interface TicketComparison {
  readonly ticketId: string;
  readonly expected: TicketCategory;
  readonly baseline: PredictionEvidence;
  readonly candidate: PredictionEvidence;
  readonly outcome: ComparisonOutcome;
}

export interface CandidateGateOutcome {
  readonly rule: RuleSet;
  readonly gate: GateComparisonResult;
  readonly comparisons: readonly TicketComparison[];
}

export interface SelectionResult {
  readonly baselineRule: RuleSet;
  readonly baselineEvaluation: EvaluationSummary;
  readonly outcomes: readonly CandidateGateOutcome[];
  /** Best candidate that PASSED the gate, or null. */
  readonly selected: CandidateGateOutcome | null;
}

export function boundRaw(raw: string): string {
  return raw.length > MAX_RAW_OUTPUT_CHARS ? `${raw.slice(0, MAX_RAW_OUTPUT_CHARS)}…` : raw;
}

export function toEvidence(p: ClassificationPrediction): PredictionEvidence {
  const predicted: PredictionLabel = p.parsedCategory ?? 'INVALID_OUTPUT';
  return Object.freeze({
    predicted,
    invalid: predicted === 'INVALID_OUTPUT',
    source: p.source,
    rawOutput: boundRaw(String(p.rawOutput))
  });
}

export function classifyChange(
  expected: TicketCategory,
  baseline: PredictionEvidence,
  candidate: PredictionEvidence
): ComparisonOutcome {
  const bOk = baseline.predicted === expected;
  const cOk = candidate.predicted === expected;
  if (!bOk && cOk) return 'IMPROVED';
  if (bOk && !cOk) return 'REGRESSED';
  if (bOk && cOk) return 'UNCHANGED_CORRECT';
  return baseline.predicted === candidate.predicted ? 'UNCHANGED_INCORRECT' : 'CHANGED_STILL_INCORRECT';
}

export function buildComparisons(
  tickets: readonly ValidationTicket[],
  basePreds: readonly ClassificationPrediction[],
  candPreds: readonly ClassificationPrediction[]
): readonly TicketComparison[] {
  const b = new Map(basePreds.map((p) => [p.ticketId, p]));
  const c = new Map(candPreds.map((p) => [p.ticketId, p]));
  return Object.freeze(
    tickets.map((t) => {
      const bp = b.get(t.id);
      const cp = c.get(t.id);
      if (!bp || !cp) throw new Error(`Missing prediction evidence for ${t.id}`);
      const baseline = toEvidence(bp);
      const candidate = toEvidence(cp);
      return Object.freeze({
        ticketId: t.id,
        expected: t.expectedCategory,
        baseline,
        candidate,
        outcome: classifyChange(t.expectedCategory, baseline, candidate)
      });
    })
  );
}

/** The evaluated tickets must be exactly the full split (no subset, no extras, no duplicates). */
export function assertCompleteCohort(
  tickets: readonly { id: string }[],
  expectedIds: readonly string[],
  splitName: 'diagnostic' | 'validation'
): void {
  const expected = new Set(expectedIds);
  const got = new Set(tickets.map((t) => t.id));
  const complete =
    tickets.length === expectedIds.length && got.size === expected.size && [...got].every((id) => expected.has(id));
  if (!complete) {
    throw new AiIntegrationError(
      'INPUT_REJECTED',
      `Incomplete ${splitName} cohort: expected all ${expectedIds.length} ${splitName} tickets, got ${tickets.length}.`,
      `Run on the full ${splitName} split.`
    );
  }
}

/**
 * Local Evidence Gate / Nano diagnostic rule: every prediction must be a complete, in-order,
 * SDK-verified ON_DEVICE result. IN_CLOUD, LOCAL_DETERMINISTIC, missing and mixed sources are rejected,
 * so a cloud fallback can never be counted as local inference.
 */
export function assertOnDeviceBatch(
  tickets: readonly { id: string }[],
  preds: readonly ClassificationPrediction[]
): void {
  if (preds.length !== tickets.length) {
    throw new AiIntegrationError(
      'INVALID_RESPONSE',
      `Incomplete evaluation: ${preds.length}/${tickets.length} predictions.`,
      'Re-run the step. Partial results are never used.'
    );
  }
  preds.forEach((p, i) => {
    if (p.ticketId !== tickets[i].id) {
      throw new AiIntegrationError(
        'INVALID_RESPONSE',
        `Prediction order mismatch at index ${i}: expected ${tickets[i].id}, got ${p.ticketId}.`,
        'Re-run the step.'
      );
    }
    if (p.source !== 'ON_DEVICE') {
      throw new AiIntegrationError(
        'SOURCE_MISMATCH',
        `Prediction ${p.ticketId} has source ${String(p.source)}; only ON_DEVICE predictions are accepted. Batch discarded.`,
        'No cloud or simulated result is accepted as local inference.'
      );
    }
  });
}

/**
 * Candidate selection on the VALIDATION split only. The holdout is never read here:
 * the function accepts only ValidationTicket[] and guards at runtime.
 * Gate thresholds and metric calculations are unchanged (runEvidenceGate / evaluatePredictions).
 */
export async function selectCandidateOnValidation(
  baselineRule: RuleSet,
  candidates: readonly RuleSet[],
  validationTickets: readonly ValidationTicket[],
  executor: TicketClassifier,
  expectedValidationIds: readonly string[] = getValidationTickets().map((t) => t.id)
): Promise<SelectionResult> {
  assertNoHoldoutContamination(validationTickets, 'candidate-selection');
  assertCompleteCohort(validationTickets, expectedValidationIds, 'validation');
  if (candidates.length === 0) {
    throw new AiIntegrationError('INPUT_REJECTED', 'No candidates to evaluate.', 'Generate cloud candidates first.');
  }

  const basePreds = await classifyBatch(validationTickets, executor, baselineRule);
  assertOnDeviceBatch(validationTickets, basePreds);
  const baseEval = evaluatePredictions(validationTickets, basePreds);

  const outcomes: CandidateGateOutcome[] = [];
  for (const rule of candidates) {
    const preds = await classifyBatch(validationTickets, executor, rule);
    assertOnDeviceBatch(validationTickets, preds);
    const gate = runEvidenceGate(baseEval, evaluatePredictions(validationTickets, preds));
    outcomes.push({ rule, gate, comparisons: buildComparisons(validationTickets, basePreds, preds) });
  }
  const passing = outcomes
    .filter((o) => o.gate.passed)
    .sort((a, b) => b.gate.macroF1Delta - a.gate.macroF1Delta);
  return { baselineRule, baselineEvaluation: baseEval, outcomes, selected: passing[0] ?? null };
}
