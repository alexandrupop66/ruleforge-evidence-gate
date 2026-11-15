import { assertNoHoldoutContamination } from '../core/dataset';
import type { DiagnosticTicket, RuleProposer, RuleSet, TicketCategory } from '../core/types';
import { TICKET_CATEGORIES } from '../core/types';
import { isNanoDiagnosticErrorList } from './diagnostic';
import { AiIntegrationError, classifyFirebaseError } from './errors';
import { verifyInferenceSource } from './inferenceSource';
import { validateProposalJson } from './proposalSchema';

/** Minimal structural view of the Firebase GenerativeModel (lets tests inject a fake). */
export interface GenerativeModelLike {
  generateContent(prompt: string): Promise<{
    response: { text(): string; inferenceSource?: unknown };
  }>;
}

export interface CandidateProvenance {
  readonly source: 'IN_CLOUD';
  readonly model: string;
  readonly parentRuleId: string;
  readonly diagnosticTicketIds: readonly string[];
  readonly generatedAtIso: string;
}

export interface CloudRuleCandidate extends RuleSet {
  readonly rationale: string;
  readonly provenance: CandidateProvenance;
}

export interface DiagnosticError {
  readonly ticket: DiagnosticTicket;
  readonly predicted: TicketCategory | 'INVALID_OUTPUT';
}

export const MAX_ERRORS_SENT = 20;

/** Builds the prompt. Contains ONLY diagnostic tickets (text + expected label) and the wrong predictions. */
export function buildProposalPrompt(
  currentRule: RuleSet,
  errors: readonly DiagnosticError[]
): string {
  const lines = errors.map(
    (e) =>
      `- id=${e.ticket.id} | ticket: ${JSON.stringify(e.ticket.text)} | correct=${e.ticket.expectedCategory} | predicted=${e.predicted}`
  );
  return [
    'You improve a classification instruction for customer-support tickets.',
    `Allowed categories: ${TICKET_CATEGORIES.join(', ')}.`,
    'The classifier must answer with exactly one category name and nothing else.',
    `Current instruction: ${JSON.stringify(currentRule.systemInstruction)}`,
    'Misclassified synthetic diagnostic examples:',
    ...lines,
    'Propose 1 to 3 concise replacement instructions that would fix these errors without overfitting to ticket ids.',
    'Reply as JSON: {"candidates":[{"systemInstruction":"...","rationale":"..."}]}'
  ].join('\n');
}

export class CloudRuleProposer implements RuleProposer {
  constructor(
    private readonly model: GenerativeModelLike,
    private readonly modelName: string,
    private readonly now: () => Date = () => new Date()
  ) {}

  async proposeCandidates(
    currentRule: RuleSet,
    diagnosticErrors: ReadonlyArray<DiagnosticError>
  ): Promise<readonly CloudRuleCandidate[]> {
    // Only error lists produced by a completed ON_DEVICE (Nano) diagnostic run are accepted.
    // Lexical-baseline errors or any hand-built list are rejected here.
    if (!isNanoDiagnosticErrorList(diagnosticErrors)) {
      throw new AiIntegrationError(
        'INPUT_REJECTED',
        'Diagnostic errors must come from a completed on-device (Nano) diagnostic run.',
        'Run the Nano diagnostic first. Lexical-baseline errors are never used for rule optimisation.'
      );
    }
    // Input boundary: only diagnostic split may reach the cloud. Throws on holdout/validation.
    assertNoHoldoutContamination(
      diagnosticErrors.map((e) => e.ticket),
      'rule-generation'
    );
    if (diagnosticErrors.length === 0) {
      throw new AiIntegrationError(
        'INPUT_REJECTED',
        'No diagnostic errors to learn from.',
        'Nothing to improve: the baseline made no diagnostic errors.'
      );
    }
    const sent = diagnosticErrors.slice(0, MAX_ERRORS_SENT);

    let text: string;
    try {
      const { response } = await this.model.generateContent(buildProposalPrompt(currentRule, sent));
      verifyInferenceSource(response.inferenceSource, 'IN_CLOUD');
      text = response.text();
    } catch (err) {
      throw classifyFirebaseError(err);
    }

    const raw = validateProposalJson(text);
    const generatedAtIso = this.now().toISOString();
    const ids = sent.map((e) => e.ticket.id);
    return raw.map((c, i) =>
      Object.freeze({
        id: `${currentRule.id}-cloud-${i + 1}`,
        version: `${currentRule.version}+cloud.${i + 1}`,
        systemInstruction: c.systemInstruction,
        createdAtIso: generatedAtIso,
        rationale: c.rationale,
        provenance: Object.freeze({
          source: 'IN_CLOUD' as const,
          model: this.modelName,
          parentRuleId: currentRule.id,
          diagnosticTicketIds: Object.freeze([...ids]),
          generatedAtIso
        })
      })
    );
  }
}
