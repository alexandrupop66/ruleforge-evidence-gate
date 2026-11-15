export const TICKET_CATEGORIES = [
  'BILLING_DISPUTE',
  'SUBSCRIPTION_CANCELLATION',
  'TECHNICAL_OUTAGE',
  'ACCOUNT_RECOVERY'
] as const;

export type TicketCategory = (typeof TICKET_CATEGORIES)[number];

export type DatasetSplit = 'diagnostic' | 'validation' | 'holdout';

export interface SupportTicket {
  readonly id: string;
  readonly split: DatasetSplit;
  readonly text: string;
  readonly expectedCategory: TicketCategory;
}

/**
 * Branded types enforce split isolation at the boundary between
 * dataset retrieval, rule generation, candidate selection, and lockbox evaluation.
 */
export interface DiagnosticTicket extends SupportTicket {
  readonly split: 'diagnostic';
  readonly __brand: 'DiagnosticTicket';
}

export interface ValidationTicket extends SupportTicket {
  readonly split: 'validation';
  readonly __brand: 'ValidationTicket';
}

export interface HoldoutTicket extends SupportTicket {
  readonly split: 'holdout';
  readonly __brand: 'HoldoutTicket';
}

export type ExecutionSource = 'ON_DEVICE' | 'IN_CLOUD' | 'LOCAL_DETERMINISTIC';

export interface ClassificationPrediction {
  readonly ticketId: string;
  readonly rawOutput: string;
  readonly parsedCategory?: TicketCategory | null;
  readonly latencyMs: number;
  readonly source: ExecutionSource;
}

export interface ClassMetrics {
  readonly category: TicketCategory;
  readonly support: number;
  readonly truePositives: number;
  readonly falsePositives: number;
  readonly falseNegatives: number;
  readonly invalidPredictions: number;
  readonly precision: number;
  readonly recall: number;
  readonly f1: number;
}

export type ConfusionMatrix = Record<
  TicketCategory,
  Record<TicketCategory | 'INVALID_OUTPUT', number>
>;

/**
 * Verifiable cohort identity and provenance metadata bound to every EvaluationSummary.
 * Ensures runEvidenceGate() cannot compare evaluations from different ticket sets or mutated labels.
 */
export interface CohortProvenance {
  readonly fingerprint: string;
  readonly split: DatasetSplit | 'mixed';
  readonly ticketIds: readonly string[];
}

export interface EvaluationSummary {
  readonly cohort: CohortProvenance;
  readonly totalTickets: number;
  readonly correctCount: number;
  readonly invalidOutputCount: number;
  readonly invalidOutputRate: number;
  readonly accuracy: number;
  readonly macroPrecision: number;
  readonly macroRecall: number;
  readonly macroF1: number;
  readonly perClass: Record<TicketCategory, ClassMetrics>;
  readonly confusionMatrix: ConfusionMatrix;
  readonly misclassifiedTicketIds: readonly string[];
}

export interface GatePolicy {
  /** Minimum non-negative delta in Macro-F1 (candidate - baseline). Default: > 0 */
  readonly minMacroF1Delta: number;
  /** Minimum non-negative delta in overall accuracy (candidate - baseline). Default: >= 0 */
  readonly minAccuracyDelta: number;
  /** Maximum allowed invalid/unparseable output rate in [0, 1]. Default: 0 */
  readonly maxInvalidOutputRate: number;
  /** Maximum allowed per-class F1 drop on any category. Default: 0 (no regressions allowed) */
  readonly maxPerClassF1Drop: number;
}

export interface GateComparisonResult {
  readonly passed: boolean;
  readonly reasons: readonly string[];
  readonly accuracyDelta: number;
  readonly macroF1Delta: number;
  readonly invalidOutputDelta: number;
  readonly perClassF1Deltas: Record<TicketCategory, number>;
  readonly baseline: EvaluationSummary;
  readonly candidate: EvaluationSummary;
}

/**
 * Future-proof interfaces kept strictly separate from the deterministic evaluation core.
 */
export interface RuleSet {
  readonly id: string;
  readonly version: string;
  readonly systemInstruction: string;
  readonly createdAtIso: string;
}

export interface TicketClassifier {
  classify(ticketText: string, rule: RuleSet): Promise<{
    rawOutput: string;
    latencyMs: number;
    source: ExecutionSource;
  }>;
}

export interface RuleProposer {
  proposeCandidates(
    currentRule: RuleSet,
    diagnosticErrors: ReadonlyArray<{
      ticket: DiagnosticTicket;
      predicted: TicketCategory | 'INVALID_OUTPUT';
    }>
  ): Promise<readonly RuleSet[]>;
}
