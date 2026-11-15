import { classifyBatch } from '../core/baselineClassifier';
import { assertNoHoldoutContamination } from '../core/dataset';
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

/** Predictions must come from a real model; the deterministic stub cannot validate rules. */
export function assertRealPredictions(preds: readonly ClassificationPrediction[]): void {
  for (const p of preds) {
    if (p.source !== 'ON_DEVICE' && p.source !== 'IN_CLOUD') {
      throw new AiIntegrationError(
        'INPUT_REJECTED',
        `Prediction ${p.ticketId} has source ${p.source}; only real ON_DEVICE/IN_CLOUD predictions may be used to gate rules.`,
        'Use a real executor. Simulated results are never presented as AI inference.'
      );
    }
  }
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
  executor: TicketClassifier
): Promise<SelectionResult> {
  assertNoHoldoutContamination(validationTickets, 'candidate-selection');

  const basePreds = await classifyBatch(validationTickets, executor, baselineRule);
  assertRealPredictions(basePreds);
  const baseEval = evaluatePredictions(validationTickets, basePreds);

  const outcomes: CandidateGateOutcome[] = [];
  for (const rule of candidates) {
    const preds = await classifyBatch(validationTickets, executor, rule);
    assertRealPredictions(preds);
    const gate = runEvidenceGate(baseEval, evaluatePredictions(validationTickets, preds));
    outcomes.push({ rule, gate, comparisons: buildComparisons(validationTickets, basePreds, preds) });
  }
  const passing = outcomes
    .filter((o) => o.gate.passed)
    .sort((a, b) => b.gate.macroF1Delta - a.gate.macroF1Delta);
  return { baselineRule, baselineEvaluation: baseEval, outcomes, selected: passing[0] ?? null };
}
