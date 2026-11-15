import type { EvaluationSummary, RuleSet } from '../core/types';
import type { NanoDiagnosticRun } from './diagnostic';
import type { SelectionResult, TicketComparison } from './selection';

export const EXPORT_SCHEMA_VERSION = 'ruleforge.evidence.v1';
export const DIAGNOSTIC_EXPORT_SCHEMA_VERSION = 'ruleforge.diagnostic.v1';

/**
 * REAL_FIREBASE: the production page (index.html) using Firebase AI Logic.
 * SIMULATION_HARNESS: the browser test harness with injected fake models. Its exports are not evidence.
 */
export type RunMode = 'REAL_FIREBASE' | 'SIMULATION_HARNESS';

function metrics(e: EvaluationSummary) {
  return {
    totalTickets: e.totalTickets,
    correctCount: e.correctCount,
    invalidOutputCount: e.invalidOutputCount,
    invalidOutputRate: e.invalidOutputRate,
    accuracy: e.accuracy,
    macroPrecision: e.macroPrecision,
    macroRecall: e.macroRecall,
    macroF1: e.macroF1,
    misclassifiedTicketIds: [...e.misclassifiedTicketIds]
  };
}

function ruleInfo(r: RuleSet) {
  const extra = r as RuleSet & { rationale?: unknown; provenance?: Record<string, unknown> };
  const prov = extra.provenance;
  return {
    id: r.id,
    version: r.version,
    systemInstruction: r.systemInstruction,
    ...(typeof extra.rationale === 'string' ? { rationale: extra.rationale } : {}),
    ...(prov
      ? {
          provenance: {
            source: prov.source,
            model: prov.model,
            parentRuleId: prov.parentRuleId,
            diagnosticTicketIds: prov.diagnosticTicketIds,
            generatedAtIso: prov.generatedAtIso
          }
        }
      : {})
  };
}

function summarize(c: readonly TicketComparison[]) {
  const n = (o: TicketComparison['outcome']) => c.filter((x) => x.outcome === o).length;
  return {
    improved: n('IMPROVED'),
    regressed: n('REGRESSED'),
    unchangedCorrect: n('UNCHANGED_CORRECT'),
    unchangedIncorrect: n('UNCHANGED_INCORRECT'),
    changedStillIncorrect: n('CHANGED_STILL_INCORRECT')
  };
}

/**
 * Builds the export from an explicit whitelist of fields. It never reads environment configuration,
 * Firebase settings or tokens, and contains no ticket text (ids and labels only).
 */
export function buildEvidenceExport(
  selection: SelectionResult,
  diagnostic: NanoDiagnosticRun | null,
  runMode: RunMode,
  now: () => Date = () => new Date()
) {
  const cohort = selection.baselineEvaluation.cohort;
  return {
    schemaVersion: EXPORT_SCHEMA_VERSION,
    runMode,
    exportedAtIso: now().toISOString(),
    split: 'validation' as const,
    cohort: { fingerprint: cohort.fingerprint, split: cohort.split, ticketIds: [...cohort.ticketIds] },
    baseline: { rule: ruleInfo(selection.baselineRule), metrics: metrics(selection.baselineEvaluation) },
    diagnostic: diagnostic
      ? {
          source: diagnostic.source,
          ruleId: diagnostic.ruleId,
          ticketCount: diagnostic.ticketCount,
          correctCount: diagnostic.correctCount,
          errorTicketIds: diagnostic.errors.map((e) => e.ticket.id),
          completedAtIso: diagnostic.completedAtIso
        }
      : null,
    selectedCandidateId: selection.selected ? selection.selected.rule.id : null,
    candidates: selection.outcomes.map((o) => ({
      rule: ruleInfo(o.rule),
      gate: {
        passed: o.gate.passed,
        reasons: [...o.gate.reasons],
        accuracyDelta: o.gate.accuracyDelta,
        macroF1Delta: o.gate.macroF1Delta,
        invalidOutputDelta: o.gate.invalidOutputDelta,
        perClassF1Deltas: { ...o.gate.perClassF1Deltas }
      },
      metrics: metrics(o.gate.candidate),
      changeSummary: summarize(o.comparisons),
      tickets: o.comparisons.map((c) => ({
        ticketId: c.ticketId,
        expected: c.expected,
        outcome: c.outcome,
        baseline: { ...c.baseline },
        candidate: { ...c.candidate }
      }))
    }))
  };
}

export type EvidenceExport = ReturnType<typeof buildEvidenceExport>;

/**
 * Diagnostic-only export: usable as soon as a Nano diagnostic run completes, including the
 * zero-error case, without cloud candidates or a validation run. Same whitelist rules as above.
 */
export function buildDiagnosticExport(
  run: NanoDiagnosticRun,
  runMode: RunMode,
  now: () => Date = () => new Date()
) {
  const cohort = run.evaluation.cohort;
  return {
    schemaVersion: DIAGNOSTIC_EXPORT_SCHEMA_VERSION,
    runMode,
    exportedAtIso: now().toISOString(),
    split: 'diagnostic' as const,
    cohort: { fingerprint: cohort.fingerprint, split: cohort.split, ticketIds: [...cohort.ticketIds] },
    source: run.source,
    baselineRuleId: run.ruleId,
    completedAtIso: run.completedAtIso,
    metrics: metrics(run.evaluation),
    errorTicketIds: run.errors.map((e) => e.ticket.id),
    correctionNeeded: run.errors.length > 0,
    tickets: run.results.map((r) => ({
      ticketId: r.ticketId,
      expected: r.expected,
      correct: r.correct,
      prediction: { ...r.evidence }
    }))
  };
}

export type DiagnosticExport = ReturnType<typeof buildDiagnosticExport>;

export function serializeEvidenceExport(e: EvidenceExport | DiagnosticExport): string {
  return JSON.stringify(e, null, 2);
}
