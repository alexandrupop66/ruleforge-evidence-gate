import {
  ClassificationPrediction,
  ClassMetrics,
  CohortProvenance,
  ConfusionMatrix,
  DatasetSplit,
  EvaluationSummary,
  GateComparisonResult,
  GatePolicy,
  SupportTicket,
  TICKET_CATEGORIES,
  TicketCategory
} from './types';

export const DEFAULT_GATE_POLICY: GatePolicy = Object.freeze({
  minMacroF1Delta: 0.000001, // Candidate must strictly improve Macro-F1 over baseline
  minAccuracyDelta: 0,       // Candidate cannot reduce overall accuracy
  maxInvalidOutputRate: 0,   // Zero invalid outputs tolerated by default
  maxPerClassF1Drop: 0       // Zero per-class F1 regression tolerated by default
});

/**
 * Strictly parses raw model output into a valid TicketCategory or null if invalid.
 * Handles exact string matches or JSON objects of shape {"category": "..."} or {"label": "..."}.
 * Rejects ambiguous outputs, extra keys, or unrecognised category strings.
 */
export function parseCategoryOutput(rawOutput: string): TicketCategory | null {
  if (typeof rawOutput !== 'string') {
    return null;
  }
  const trimmed = rawOutput.trim();
  if (trimmed.length === 0) {
    return null;
  }

  // 1. Direct exact match (ignoring surrounding single/double quotes)
  const unquoted = trimmed.replace(/^["']|["']$/g, '').trim();
  if ((TICKET_CATEGORIES as readonly string[]).includes(unquoted)) {
    return unquoted as TicketCategory;
  }

  // 2. Structured JSON object match
  if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
    try {
      const parsed = JSON.parse(trimmed) as unknown;
      if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
        return null;
      }
      const record = parsed as Record<string, unknown>;
      const keys = Object.keys(record);
      if (keys.length === 0 || keys.some((k) => k !== 'category' && k !== 'label')) {
        return null; // strict schema: only "category" and/or "label" allowed
      }
      const hasCategory = 'category' in record;
      const hasLabel = 'label' in record;
      if (hasCategory && hasLabel && record.category !== record.label) {
        return null;
      }
      const candidate = record.category ?? record.label;
      if (
        typeof candidate === 'string' &&
        (TICKET_CATEGORIES as readonly string[]).includes(candidate.trim())
      ) {
        return candidate.trim() as TicketCategory;
      }
    } catch {
      return null;
    }
  }

  return null;
}

/**
 * Computes a deterministic FNV-1a 64-bit hex fingerprint over the canonical cohort
 * (ticket ID, split, expectedCategory, and normalized text) to guarantee dataset provenance.
 */
export function computeCohortProvenance(tickets: readonly SupportTicket[]): CohortProvenance {
  const seenIds = new Set<string>();
  const splits = new Set<DatasetSplit>();

  for (const ticket of tickets) {
    if (seenIds.has(ticket.id)) {
      throw new Error(`Duplicate ticket ID in evaluated cohort: ${ticket.id}`);
    }
    seenIds.add(ticket.id);
    splits.add(ticket.split);
  }

  const canonicalTickets = [...tickets].sort((a, b) => a.id.localeCompare(b.id));
  const canonicalIds = Object.freeze(canonicalTickets.map((t) => t.id));

  let hash = 0xcbf29ce484222325n;
  const prime = 0x100000001b3n;
  const mask = 0xffffffffffffffffn;

  const payload = canonicalTickets
    .map((t) => `${t.id}|${t.split}|${t.expectedCategory}|${t.text.trim()}`)
    .join('\n');

  for (let i = 0; i < payload.length; i++) {
    hash ^= BigInt(payload.charCodeAt(i));
    hash = (hash * prime) & mask;
  }

  const split: DatasetSplit | 'mixed' =
    splits.size === 1 ? [...splits][0] : 'mixed';

  return Object.freeze({
    fingerprint: `fnv64:${hash.toString(16).padStart(16, '0')}:n=${canonicalTickets.length}`,
    split,
    ticketIds: canonicalIds
  });
}

function createEmptyConfusionMatrix(): ConfusionMatrix {
  const matrix = {} as ConfusionMatrix;
  for (const actual of TICKET_CATEGORIES) {
    matrix[actual] = {
      BILLING_DISPUTE: 0,
      SUBSCRIPTION_CANCELLATION: 0,
      TECHNICAL_OUTAGE: 0,
      ACCOUNT_RECOVERY: 0,
      INVALID_OUTPUT: 0
    };
  }
  return matrix;
}

function roundMetric(value: number): number {
  return Math.round(value * 1_000_000) / 1_000_000;
}

/**
 * Deterministically computes accuracy, macro-F1, per-class metrics, confusion matrix,
 * and invalid-output statistics for a given ticket split and prediction set.
 *
 * Defects repaired:
 * 1. rawOutput is strictly authoritative. If parsedCategory is supplied and contradicts
 *    parseCategoryOutput(rawOutput), an explicit error is thrown.
 * 2. Every prediction ticketId must belong to the evaluated ticket set (rejects missing,
 *    duplicate, and unexpected/out-of-cohort ticket IDs).
 * 3. Attaches verifiable CohortProvenance (fingerprint, split, canonical ticketIds).
 */
export function evaluatePredictions(
  tickets: readonly SupportTicket[],
  predictions: readonly ClassificationPrediction[]
): EvaluationSummary {
  if (tickets.length === 0) {
    throw new Error('Cannot evaluate an empty ticket list.');
  }

  const cohort = computeCohortProvenance(tickets);
  const validTicketIdSet = new Set<string>(cohort.ticketIds);

  const predictionMap = new Map<string, ClassificationPrediction>();
  for (const pred of predictions) {
    if (!pred || typeof pred.ticketId !== 'string' || pred.ticketId.trim().length === 0) {
      throw new Error('Prediction entry has an invalid or empty ticketId.');
    }
    if (predictionMap.has(pred.ticketId)) {
      throw new Error(`Duplicate prediction found for ticketId: ${pred.ticketId}`);
    }
    if (!validTicketIdSet.has(pred.ticketId)) {
      throw new Error(
        `Unexpected prediction for ticketId outside evaluated dataset: ${pred.ticketId}`
      );
    }
    predictionMap.set(pred.ticketId, pred);
  }

  const confusionMatrix = createEmptyConfusionMatrix();
  const misclassifiedTicketIds: string[] = [];
  let correctCount = 0;
  let invalidOutputCount = 0;

  for (const ticket of tickets) {
    const pred = predictionMap.get(ticket.id);
    if (!pred) {
      throw new Error(`Missing prediction for ticketId: ${ticket.id}`);
    }

    // Defect #1 Fix: rawOutput is strictly authoritative.
    const authoritativeCategory = parseCategoryOutput(pred.rawOutput);
    if (
      pred.parsedCategory !== undefined &&
      pred.parsedCategory !== authoritativeCategory
    ) {
      throw new Error(
        `Inconsistent prediction for ticketId ${ticket.id}: parsedCategory (${String(
          pred.parsedCategory
        )}) contradicts authoritative rawOutput (${JSON.stringify(pred.rawOutput)} -> ${String(
          authoritativeCategory
        )}).`
      );
    }

    if (authoritativeCategory === null) {
      invalidOutputCount += 1;
      confusionMatrix[ticket.expectedCategory].INVALID_OUTPUT += 1;
      misclassifiedTicketIds.push(ticket.id);
    } else {
      confusionMatrix[ticket.expectedCategory][authoritativeCategory] += 1;
      if (authoritativeCategory === ticket.expectedCategory) {
        correctCount += 1;
      } else {
        misclassifiedTicketIds.push(ticket.id);
      }
    }
  }

  const perClass = {} as Record<TicketCategory, ClassMetrics>;
  let macroPrecisionSum = 0;
  let macroRecallSum = 0;
  let macroF1Sum = 0;

  for (const category of TICKET_CATEGORIES) {
    const tp = confusionMatrix[category][category];
    let support = 0;
    for (const col of [...TICKET_CATEGORIES, 'INVALID_OUTPUT'] as const) {
      support += confusionMatrix[category][col];
    }
    const fn = support - tp;

    let fp = 0;
    for (const otherActual of TICKET_CATEGORIES) {
      if (otherActual !== category) {
        fp += confusionMatrix[otherActual][category];
      }
    }

    const invalidPredictions = confusionMatrix[category].INVALID_OUTPUT;
    const precision = tp + fp === 0 ? 0 : tp / (tp + fp);
    const recall = support === 0 ? 0 : tp / support;
    const f1 =
      precision + recall === 0 ? 0 : (2 * precision * recall) / (precision + recall);

    perClass[category] = {
      category,
      support,
      truePositives: tp,
      falsePositives: fp,
      falseNegatives: fn,
      invalidPredictions,
      precision: roundMetric(precision),
      recall: roundMetric(recall),
      f1: roundMetric(f1)
    };

    macroPrecisionSum += precision;
    macroRecallSum += recall;
    macroF1Sum += f1;
  }

  const classCount = TICKET_CATEGORIES.length;
  const totalTickets = tickets.length;

  return {
    cohort,
    totalTickets,
    correctCount,
    invalidOutputCount,
    invalidOutputRate: roundMetric(invalidOutputCount / totalTickets),
    accuracy: roundMetric(correctCount / totalTickets),
    macroPrecision: roundMetric(macroPrecisionSum / classCount),
    macroRecall: roundMetric(macroRecallSum / classCount),
    macroF1: roundMetric(macroF1Sum / classCount),
    perClass,
    confusionMatrix,
    misclassifiedTicketIds: Object.freeze(misclassifiedTicketIds)
  };
}

function assertMatchingCohortProvenance(
  baseline: EvaluationSummary,
  candidate: EvaluationSummary
): void {
  if (baseline.totalTickets !== candidate.totalTickets) {
    throw new Error(
      `Ticket count mismatch between baseline (${baseline.totalTickets}) and candidate (${candidate.totalTickets}).`
    );
  }

  if (!baseline.cohort || !candidate.cohort) {
    throw new Error(
      'Cohort provenance metadata is missing from baseline or candidate EvaluationSummary.'
    );
  }

  if (baseline.cohort.split !== candidate.cohort.split) {
    throw new Error(
      `Dataset split mismatch: baseline evaluated on "${baseline.cohort.split}" vs candidate on "${candidate.cohort.split}".`
    );
  }

  if (baseline.cohort.ticketIds.length !== candidate.cohort.ticketIds.length) {
    throw new Error(
      `Cohort ticket ID count mismatch (${baseline.cohort.ticketIds.length} vs ${candidate.cohort.ticketIds.length}).`
    );
  }

  for (let i = 0; i < baseline.cohort.ticketIds.length; i++) {
    if (baseline.cohort.ticketIds[i] !== candidate.cohort.ticketIds[i]) {
      throw new Error(
        `Dataset cohort mismatch at index ${i}: baseline ticket "${baseline.cohort.ticketIds[i]}" !== candidate ticket "${candidate.cohort.ticketIds[i]}".`
      );
    }
  }

  if (baseline.cohort.fingerprint !== candidate.cohort.fingerprint) {
    throw new Error(
      `Dataset provenance fingerprint mismatch: baseline (${baseline.cohort.fingerprint}) !== candidate (${candidate.cohort.fingerprint}).`
    );
  }
}

/**
 * Deterministic Evidence Gate comparing a candidate rule evaluation against a baseline
 * evaluation on the exact same ticket cohort.
 */
export function runEvidenceGate(
  baseline: EvaluationSummary,
  candidate: EvaluationSummary,
  policy: GatePolicy = DEFAULT_GATE_POLICY
): GateComparisonResult {
  // Defect #3 Fix: Verify cohort identity & provenance before comparing metrics.
  assertMatchingCohortProvenance(baseline, candidate);

  const accuracyDelta = roundMetric(candidate.accuracy - baseline.accuracy);
  const macroF1Delta = roundMetric(candidate.macroF1 - baseline.macroF1);
  const invalidOutputDelta = candidate.invalidOutputCount - baseline.invalidOutputCount;

  const perClassF1Deltas = {} as Record<TicketCategory, number>;
  const reasons: string[] = [];

  if (candidate.invalidOutputRate > policy.maxInvalidOutputRate) {
    reasons.push(
      `Invalid output rate (${candidate.invalidOutputRate}) exceeds policy maximum (${policy.maxInvalidOutputRate}).`
    );
  }

  if (macroF1Delta < policy.minMacroF1Delta) {
    reasons.push(
      `Macro-F1 delta (${macroF1Delta}) is below required minimum (${policy.minMacroF1Delta}).`
    );
  }

  if (accuracyDelta < policy.minAccuracyDelta) {
    reasons.push(
      `Accuracy delta (${accuracyDelta}) is below required minimum (${policy.minAccuracyDelta}).`
    );
  }

  for (const category of TICKET_CATEGORIES) {
    const baseF1 = baseline.perClass[category].f1;
    const candF1 = candidate.perClass[category].f1;
    const delta = roundMetric(candF1 - baseF1);
    perClassF1Deltas[category] = delta;

    if (baseF1 - candF1 > policy.maxPerClassF1Drop) {
      reasons.push(
        `Per-class F1 regression on ${category}: dropped from ${baseF1} to ${candF1} (delta ${delta}).`
      );
    }
  }

  const passed = reasons.length === 0;
  if (passed) {
    reasons.push(
      `PASS: Macro-F1 delta +${macroF1Delta}, Accuracy delta +${accuracyDelta}, 0 regressions, ${candidate.invalidOutputCount} invalid outputs.`
    );
  }

  return {
    passed,
    reasons,
    accuracyDelta,
    macroF1Delta,
    invalidOutputDelta,
    perClassF1Deltas,
    baseline,
    candidate
  };
}
