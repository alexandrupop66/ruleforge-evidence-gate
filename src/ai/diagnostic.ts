import { classifyBatch } from '../core/baselineClassifier';
import { assertNoHoldoutContamination } from '../core/dataset';
import { evaluatePredictions } from '../core/evidenceGate';
import type {
  DiagnosticTicket,
  EvaluationSummary,
  RuleSet,
  TicketCategory,
  TicketClassifier
} from '../core/types';
import type { DiagnosticError } from './cloudProposer';
import { AiIntegrationError } from './errors';
import { toEvidence, type PredictionEvidence } from './selection';

/**
 * Registry of error lists produced by a completed, source-verified ON_DEVICE diagnostic run.
 * The cloud proposer accepts ONLY lists registered here, so lexical-baseline errors (or any
 * hand-built list) cannot enter the optimisation loop.
 */
const NANO_ERROR_LISTS = new WeakSet<object>();

export function isNanoDiagnosticErrorList(value: unknown): value is readonly DiagnosticError[] {
  return typeof value === 'object' && value !== null && NANO_ERROR_LISTS.has(value);
}

export interface NanoDiagnosticTicketResult {
  readonly ticketId: string;
  readonly expected: TicketCategory;
  readonly evidence: PredictionEvidence;
  readonly correct: boolean;
}

export interface NanoDiagnosticRun {
  readonly source: 'ON_DEVICE';
  readonly ruleId: string;
  readonly ticketCount: number;
  readonly correctCount: number;
  readonly evaluation: EvaluationSummary;
  readonly results: readonly NanoDiagnosticTicketResult[];
  /** Misclassified (incl. invalid-output) diagnostic tickets, produced ONLY from ON_DEVICE predictions. */
  readonly errors: readonly DiagnosticError[];
  readonly completedAtIso: string;
}

/**
 * Classifies every supplied diagnostic ticket with the on-device executor.
 * Fails closed: any executor error, non-ON_DEVICE source, id mismatch or incomplete batch throws and
 * yields no run (no partial results).
 */
export async function runNanoDiagnostic(
  tickets: readonly DiagnosticTicket[],
  executor: TicketClassifier,
  rule: RuleSet,
  now: () => Date = () => new Date()
): Promise<NanoDiagnosticRun> {
  assertNoHoldoutContamination(tickets, 'rule-generation'); // diagnostic split only
  if (tickets.length === 0) {
    throw new AiIntegrationError('INPUT_REJECTED', 'No diagnostic tickets supplied.', 'Nothing to run.');
  }

  let preds;
  try {
    preds = await classifyBatch(tickets, executor, rule);
  } catch (err) {
    if (err instanceof AiIntegrationError) throw err;
    throw new AiIntegrationError(
      'ON_DEVICE_FAILED',
      `Diagnostic batch failed: ${err instanceof Error ? err.message : String(err)}`,
      'Retry the diagnostic run. No partial results are kept and the cloud is not used.'
    );
  }

  if (preds.length !== tickets.length) {
    throw new AiIntegrationError(
      'INVALID_RESPONSE',
      `Incomplete diagnostic batch: ${preds.length}/${tickets.length} predictions.`,
      'Retry the diagnostic run.'
    );
  }
  preds.forEach((p, i) => {
    if (p.ticketId !== tickets[i].id) {
      throw new AiIntegrationError('INVALID_RESPONSE', `Prediction order mismatch at index ${i}.`, 'Retry.');
    }
    if (p.source !== 'ON_DEVICE') {
      throw new AiIntegrationError(
        'SOURCE_MISMATCH',
        `Prediction ${p.ticketId} reported source ${p.source}; ON_DEVICE required. Diagnostic run discarded.`,
        'No fallback is performed.'
      );
    }
  });

  const evaluation = evaluatePredictions(tickets, preds);
  const results: NanoDiagnosticTicketResult[] = [];
  const errors: DiagnosticError[] = [];
  tickets.forEach((t, i) => {
    const evidence = toEvidence(preds[i]);
    const correct = evidence.predicted === t.expectedCategory;
    results.push(Object.freeze({ ticketId: t.id, expected: t.expectedCategory, evidence, correct }));
    if (!correct) errors.push(Object.freeze({ ticket: t, predicted: evidence.predicted }));
  });

  const errorList = Object.freeze(errors);
  NANO_ERROR_LISTS.add(errorList);
  return Object.freeze({
    source: 'ON_DEVICE' as const,
    ruleId: rule.id,
    ticketCount: tickets.length,
    correctCount: evaluation.correctCount,
    evaluation,
    results: Object.freeze(results),
    errors: errorList,
    completedAtIso: now().toISOString()
  });
}
