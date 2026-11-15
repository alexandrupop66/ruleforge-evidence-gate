import { classifyBatch } from '../core/baselineClassifier';
import { assertNoHoldoutContamination } from '../core/dataset';
import { evaluatePredictions, runEvidenceGate } from '../core/evidenceGate';
import type {
  ClassificationPrediction,
  GateComparisonResult,
  RuleSet,
  TicketClassifier,
  ValidationTicket
} from '../core/types';
import { AiIntegrationError } from './errors';

export interface CandidateGateOutcome {
  readonly rule: RuleSet;
  readonly gate: GateComparisonResult;
}

export interface SelectionResult {
  readonly outcomes: readonly CandidateGateOutcome[];
  /** Best candidate that PASSED the gate, or null. */
  readonly selected: CandidateGateOutcome | null;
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
    outcomes.push({ rule, gate });
  }
  const passing = outcomes
    .filter((o) => o.gate.passed)
    .sort((a, b) => b.gate.macroF1Delta - a.gate.macroF1Delta);
  return { outcomes, selected: passing[0] ?? null };
}
