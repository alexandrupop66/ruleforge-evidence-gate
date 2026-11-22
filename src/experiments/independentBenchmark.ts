import type { DiagnosticTicket, RuleSet, TicketCategory, ValidationTicket } from '../core/types';
import { TICKET_CATEGORIES } from '../core/types';
import type { SelectionResult } from '../ai/selection';

/**
 * Independent experiment V1. No original ticket data or holdout is imported or read.
 * The uploaded benchmark's raw bytes must match the pre-inference SHA-256 exactly.
 */
export const BENCHMARK_ID = 'RF-EDGE-20261122-V1';
export const BENCHMARK_SHA256 = '7b63b948004438fb6535acb00f6771dc509708d83ad43a425a18a2a5ec82852c';
export const DIAGNOSTIC_IDS = Object.freeze(Array.from({ length: 15 }, (_, i) => 'RF-ID' + String(i + 1).padStart(2, '0')));
export const VALIDATION_IDS = Object.freeze(Array.from({ length: 15 }, (_, i) => 'RF-IV' + String(i + 1).padStart(2, '0')));

/** Exact rule-v0 instruction from frozen src/main.ts at bcacbd2. */
export const FROZEN_BASELINE_RULE: RuleSet = Object.freeze({
  id: 'rule-v0',
  version: '0.1.0-lexical',
  systemInstruction: 'Classify the customer support ticket into BILLING_DISPUTE, SUBSCRIPTION_CANCELLATION, TECHNICAL_OUTAGE, or ACCOUNT_RECOVERY.',
  createdAtIso: '2026-11-14T00:00:00.000Z'
});

export interface IndependentBenchmark {
  readonly diagnostic: readonly DiagnosticTicket[];
  readonly validation: readonly ValidationTicket[];
  readonly sha256: string;
  readonly benchmarkId: typeof BENCHMARK_ID;
}

function isRecord(x: unknown): x is Record<string, unknown> {
  return typeof x === 'object' && x !== null && !Array.isArray(x);
}

function check(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error('BENCHMARK_REJECTED: ' + message);
}

export function parseFrozenBenchmark(input: unknown): Omit<IndependentBenchmark, 'sha256'> {
  check(isRecord(input), 'top-level object missing');
  check(input.schemaVersion === 'ruleforge.independent_benchmark.v1', 'wrong schema');
  check(input.benchmarkId === BENCHMARK_ID, 'wrong benchmark identity');
  check(input.status === 'PROPOSED_FOR_PRE_INFERENCE_REVIEW', 'unexpected dataset version');
  check(input.isExistingRuleForgeDataset === false && input.holdoutIncluded === false, 'original dataset/holdout not permitted');
  check(Array.isArray(input.tickets) && input.tickets.length === 30, 'expected exactly 30 new tickets');
  const tickets = input.tickets as unknown[];
  const seenIds = new Set<string>();
  const seenTexts = new Set<string>();
  const diagnostic: DiagnosticTicket[] = [];
  const validation: ValidationTicket[] = [];
  const allowed = new Set<string>([...DIAGNOSTIC_IDS, ...VALIDATION_IDS]);

  for (const raw of tickets) {
    check(isRecord(raw), 'invalid ticket record');
    const { id, split, text, expectedCategory } = raw;
    check(typeof id === 'string' && allowed.has(id), 'unknown or original ID');
    check(!seenIds.has(id), 'duplicate ticket ID: ' + id);
    seenIds.add(id);
    check(split === (id.startsWith('RF-ID') ? 'diagnostic' : 'validation'), 'wrong split for ' + id);
    check(typeof text === 'string' && text.length >= 20 && text === text.trim(), 'invalid ticket text: ' + id);
    check(!seenTexts.has(text.toLowerCase()), 'duplicate ticket text');
    seenTexts.add(text.toLowerCase());
    check(typeof expectedCategory === 'string' && (TICKET_CATEGORIES as readonly string[]).includes(expectedCategory), 'invalid gold label: ' + id);
    // Only the minimal validated fields enter the model. challengeType and labels are never
    // transmitted to cloud except as the existing proposer explicitly uses misclassified
    // diagnostic ticket text and expectedCategory.
    if (split === 'diagnostic') {
      diagnostic.push(Object.freeze({
        id, split, text, expectedCategory: expectedCategory as TicketCategory, __brand: 'DiagnosticTicket'
      }));
    } else {
      validation.push(Object.freeze({
        id, split: 'validation' as const, text, expectedCategory: expectedCategory as TicketCategory, __brand: 'ValidationTicket'
      }));
    }
  }
  check(DIAGNOSTIC_IDS.every((id) => seenIds.has(id)) && VALIDATION_IDS.every((id) => seenIds.has(id)), 'incomplete benchmark cohort');
  check(diagnostic.length === 15 && validation.length === 15, 'wrong split sizes');
  // Freeze by canonical predeclared ID order, independent of JSON ordering.
  diagnostic.sort((a, b) => DIAGNOSTIC_IDS.indexOf(a.id) - DIAGNOSTIC_IDS.indexOf(b.id));
  validation.sort((a, b) => VALIDATION_IDS.indexOf(a.id) - VALIDATION_IDS.indexOf(b.id));
  return Object.freeze({
    benchmarkId: BENCHMARK_ID,
    diagnostic: Object.freeze(diagnostic),
    validation: Object.freeze(validation)
  });
}

export async function loadFrozenBenchmark(file: File): Promise<IndependentBenchmark> {
  check(file.name === 'benchmark_tickets_v1.json', 'wrong filename');
  const bytes = await file.arrayBuffer();
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  const hash = Array.from(new Uint8Array(digest), (x) => x.toString(16).padStart(2, '0')).join('');
  check(hash === BENCHMARK_SHA256, 'SHA-256 does not match the pre-inference archive');
  const parsed: unknown = JSON.parse(new TextDecoder().decode(bytes));
  return Object.freeze({ ...parseFrozenBenchmark(parsed), sha256: hash });
}

export interface CandidateRepeatVerdict {
  readonly candidateId: string;
  readonly firstGatePassed: boolean;
  readonly secondGatePassed: boolean;
  readonly netGainFirst: number;
  readonly netGainSecond: number;
  readonly stableImprovement: boolean;
}

export interface RepeatVerdict {
  readonly baselineFlipCount: number;
  readonly candidateVerdicts: readonly CandidateRepeatVerdict[];
  readonly anyStableImprovement: boolean;
}

/** Two complete validation runs. A single lucky PASS is never called repeatable. */
export function assessValidationRepeats(first: SelectionResult, second: SelectionResult): RepeatVerdict {
  check(first.outcomes.length > 0 && first.outcomes.length === second.outcomes.length, 'candidate count mismatch');
  check(first.baselineRule.id === FROZEN_BASELINE_RULE.id && second.baselineRule.id === FROZEN_BASELINE_RULE.id, 'baseline rule mismatch');
  check(first.baselineRule.systemInstruction === FROZEN_BASELINE_RULE.systemInstruction && second.baselineRule.systemInstruction === FROZEN_BASELINE_RULE.systemInstruction, 'baseline text changed');
  check(first.baselineEvaluation.cohort.fingerprint === second.baselineEvaluation.cohort.fingerprint, 'cohort fingerprint changed');
  check(first.baselineEvaluation.cohort.split === 'validation' && second.baselineEvaluation.cohort.split === 'validation', 'not validation cohorts');
  check(first.baselineEvaluation.cohort.ticketIds.length === 15 && VALIDATION_IDS.every((id) => first.baselineEvaluation.cohort.ticketIds.includes(id)), 'unexpected validation cohort');

  const left = first.outcomes[0].comparisons;
  const right = second.outcomes[0].comparisons;
  check(left.length === 15 && right.length === 15, 'incomplete per-ticket evidence');
  const firstMap = new Map(left.map((x) => [x.ticketId, x]));
  const secondMap = new Map(right.map((x) => [x.ticketId, x]));
  let baselineFlipCount = 0;
  for (const id of VALIDATION_IDS) {
    const a = firstMap.get(id);
    const b = secondMap.get(id);
    check(a && b && a.baseline.source === 'ON_DEVICE' && b.baseline.source === 'ON_DEVICE', 'missing on-device baseline: ' + id);
    if (a.baseline.predicted !== b.baseline.predicted) baselineFlipCount++;
  }

  const verdicts: CandidateRepeatVerdict[] = first.outcomes.map((a, index) => {
    const b = second.outcomes[index];
    check(a.rule.id === b.rule.id && a.rule.systemInstruction === b.rule.systemInstruction, 'candidate changed between runs');
    check(a.comparisons.length === 15 && b.comparisons.length === 15, 'incomplete candidate comparisons');
    for (const id of VALIDATION_IDS) {
      const aRow = a.comparisons.find((c) => c.ticketId === id);
      const bRow = b.comparisons.find((c) => c.ticketId === id);
      check(aRow && bRow && aRow.candidate.source === 'ON_DEVICE' && bRow.candidate.source === 'ON_DEVICE', 'missing on-device candidate: ' + id);
    }
    const net = (rows: typeof a.comparisons) =>
      rows.filter((x) => x.outcome === 'IMPROVED').length - rows.filter((x) => x.outcome === 'REGRESSED').length;
    const n1 = net(a.comparisons);
    const n2 = net(b.comparisons);
    const stable =
      a.gate.passed && b.gate.passed &&
      n1 >= 2 && n2 >= 2 &&
      n1 > baselineFlipCount && n2 > baselineFlipCount &&
      a.gate.candidate.invalidOutputCount === 0 && b.gate.candidate.invalidOutputCount === 0 &&
      Object.values(a.gate.perClassF1Deltas).every((x) => x >= 0) &&
      Object.values(b.gate.perClassF1Deltas).every((x) => x >= 0);
    return Object.freeze({
      candidateId: a.rule.id, firstGatePassed: a.gate.passed, secondGatePassed: b.gate.passed,
      netGainFirst: n1, netGainSecond: n2, stableImprovement: stable
    });
  });
  return Object.freeze({
    baselineFlipCount, candidateVerdicts: Object.freeze(verdicts),
    anyStableImprovement: verdicts.some((x) => x.stableImprovement)
  });
}
